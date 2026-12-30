import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captureBook,observe} from '../src/watch.js';
import {detailId,savedReplies} from '../src/saved.js';
import {decoder,requestInfo} from '../src/stream.js';
import {result,receipt} from '../src/model.js';
import {Ledger} from '../src/ledger.js';

const selected='gpt-6.3-astra-wm', resolved='gpt-6', origin='https://chatgpt.com';
const sse=v=>'data: '+JSON.stringify(v)+'\n\n';
const complete={type:'response.completed',response:{model:resolved,status:'completed'}};
const route={type:'server_ste_metadata',metadata:{model_slug:selected,resolved_model_slug:resolved}};
const wire=(data,outer={})=>JSON.stringify({payload:{...outer,payload:{encoded_item:data}}});
const done={type:'message_stream_complete'};
const wait=()=>new Promise(resolve=>setImmediate(resolve));
function runner(){
  const records=[];
  const book=captureBook(s=>records.push(JSON.parse(s)),Date.now,origin);
  const begin=(info={},key='main')=>book.start({requested:selected,cid:'alpha',...info},'/c/alpha',key);
  return {book,begin,records,last:()=>records.at(-1).record};
}
const put=(book,t)=>decoder(e=>book.apply(t,e,'sse'),()=>book.apply(t,{issue:true},'sse'));
for(const [field,key] of [['turn_exchange_id','exchange'],['working_turn_id','working']]){
  test('handoff follows only the matching '+field,()=>{
    const {begin,book,last}=runner();
    const turn=begin(requestInfo({model:selected,[field]:'turn-a'}));
    assert.equal(turn[key],'turn-a');
    put(book,turn).read({type:'stream_handoff'});
    book.endHTTP(turn);
    book.socket(wire(complete,{[field]:'turn-b'}));
    assert.equal(book.count(),1);
    book.socket(wire({...complete,conversation_id:'elsewhere'},{[field]:'turn-a'}));
    assert.equal(book.count(),1);
    book.socket(wire(complete,{[field]:'turn-a'}));
    assert.equal(book.count(),0);
    assert.equal(result(last()).alert,true);
    assert.deepEqual(last().completed,[resolved]);
    assert.doesNotMatch(JSON.stringify(receipt(last())),/turn-a|alpha/);
  });
}
test('simultaneous work tasks with overlapping IDs never resolve off a shared anchor',()=>{
  const {begin,book,records}=runner();
  for(const id of ['a','b']){
    const t=begin({exchange:'shared',working:id},id);
    book.apply(t,{handoff:true},'sse');
    book.endHTTP(t);
  }
  book.socket(wire(complete,{turn_exchange_id:'shared'}));
  assert.equal(book.count(),2);
  book.socket(wire(complete,{working_turn_id:'b',turn_exchange_id:'unrelated'}));
  assert.equal(book.count(),2);
  book.socket(wire(complete,{working_turn_id:'b',turn_exchange_id:'shared'}));
  assert.equal(book.count(),1);
  assert.equal(records.at(-1).record.key,'b');
});
test('work turn can learn its anchor from the handoff itself and use a nested SSE stream',()=>{
  const {begin,book,last}=runner(),t=begin();
  put(book,t).read({type:'stream_handoff',turn_exchange_id:'ex',options:[{type:'subscribe_ws_topic',topic_id:'hub'}]});
  book.endHTTP(t);
  book.socket(wire(sse(route)+sse(done),{turn_exchange_id:'wrong',topic_id:'hub'}));
  assert.equal(book.count(),1);
  book.socket(wire(sse(route)+sse(done),{turn_exchange_id:'ex'}));
  assert.equal(book.count(),0);
  assert.equal(result(last()).code,'different');
});
test('initial, final and incomplete Responses events stay distinct',()=>{
  for(const [status,expected] of [['completed','different'],['failed','partial'],['in_progress','partial']]){
    const {begin,book,last}=runner(),t=begin(),d=put(book,t);
    d.read({type:'response.created',response:{model:selected}});
    assert.equal(result(last()).alert,false);
    d.read({response:{model:resolved,status}},'response.completed');
    book.endHTTP(t);
    assert.equal(result(last()).code,expected);
  }
});
test('assistant metadata keeps default and server request separate from actual request',()=>{
  const {begin,book,last}=runner(),t=begin({requested:''});
  const d=put(book,t);
  d.read({message:{author:{role:'assistant'},metadata:{resolved_model_slug:resolved,
    requested_model_slug:'gpt-6.2-sol',default_model_slug:selected}}});
  book.endHTTP(t);
  assert.equal(result(last()).code,'noRequest');
  assert.equal(last().savedDefault,selected);
  assert.equal(last().serverRequest,'gpt-6.2-sol');
  assert.equal(receipt(last()).model,null);
});
test('batched deltas preserve channel role, text and tools cannot label the reply',()=>{
  const {begin,book,last}=runner(),t=begin();
  const d=put(book,t);
  d.read([{c:2,o:'add',p:'',v:{message:{author:{role:'tool'}}}},
    {c:1,o:'add',p:'',v:{message:{author:{role:'assistant'}}}},
    {c:2,o:'add',p:'/message/metadata/resolved_model_slug',v:selected},
    {c:1,o:'add',p:'/message/content/parts/0',v:route},
    {c:1,o:'add',p:'/message/metadata/resolved_model_slug',v:resolved}],'delta');
  book.endHTTP(t);assert.deepEqual(last().resolved,[resolved]);
});
function makeWindow(payloads){
  const calls=[],outputs=[];
  const win={location:new URL(origin+'/c/alpha'),setInterval:()=>1,fetch(url){
    calls.push(url);
    const item=payloads.get(url);
    if (typeof item==='string')return Promise.resolve(new Response(item,{headers:{'Content-Type':'text/event-stream'}}));
    return Promise.resolve(Response.json(item||{}));
  }};
  observe(win,s=>outputs.push(JSON.parse(s)));
  return {win,outputs,calls};
}
test('same-origin SSE continuation uses the exact endpoint and never calls it independently',async()=>{
  const post='/backend-api/f/conversation',follow='/backend-api/f/resume/demo?start=9';
  const start=sse({type:'stream_handoff',options:[{type:'resume_sse_endpoint',endpoint:follow}]});
  const {win,outputs,calls}=makeWindow(new Map([[post,start],[follow,sse(route)+sse(done)]]));
  await win.fetch(post,{method:'POST',body:JSON.stringify({model:selected})});
  await wait();assert.deepEqual(calls,[post]);assert.equal(outputs.at(-1).record.phase,'handoff');
  await win.fetch(follow+'0');await wait();
  assert.equal(outputs.at(-1).record.phase,'handoff');
  const response=await win.fetch(follow);assert.equal(await response.text(),sse(route)+sse(done));
  await wait();assert.deepEqual(calls,[post,follow+'0',follow]);
  assert.equal(result(outputs.at(-1).record).code,'different');
  assert.doesNotMatch(JSON.stringify(outputs),/resume|start=9/);
});
test('off-site or ambiguous handoff URLs can never take over a turn',()=>{
  const {book,begin}=runner();
  book.apply(begin({} ),{handoff:true,resume:'https://example.org/backend-api/f/demo'},'sse');
  assert.equal(book.resume('https://example.org/backend-api/f/demo'),undefined);
  for (const key of ['b','c'])book.apply(begin({},key),{handoff:true,resume:'/backend-api/shared'},'sse');
  assert.equal(book.resume('/backend-api/shared'),undefined);
});
function snapshot() {
  const reply=(id,parent,extra={})=>({id,parent,message:{id,author:{role:'assistant'},status:'finished_successfully',
    create_time:1700000000,content:{content_type:'text',parts:['DRAFT_PRIVATE']},
    metadata:{default_model_slug:selected,model_slug:selected,resolved_model_slug:resolved},...extra}});
  return {conversation_id:'alpha',current_node:'visible',mapping:{
    prior:reply('prior','root',{metadata:{model_slug:selected}}),
    unseen:reply('unseen','prior',{metadata:{is_visually_hidden_from_conversation:true,model_slug:selected}}),
    tool:reply('tool','unseen',{recipient:'sandbox'}),fork:reply('fork','prior'),
    visible:reply('visible','tool'),root:{parent:null,message:null}
  }};
}
test('history reads only the visible branch, never exports content or invents a request',()=>{
  const page=snapshot(),rows=savedReplies(page,'alpha');
  assert.deepEqual(rows.map(r=>r.message),['visible','prior']);
  assert.equal(result(rows[0].record).code,'savedDiff');
  assert.equal(result(rows[0].record).alert,false);
  assert.equal(result(rows[1].record).code,'savedLabel');
  assert.equal(receipt(rows[0].record).model,null);
  assert.doesNotMatch(JSON.stringify(rows),/DRAFT_PRIVATE|fork|unseen/);
  assert.deepEqual(savedReplies(page,'beta'),[]);
  page.mapping.prior.parent='visible';
  assert.equal(savedReplies(page,'alpha').length,2);
});
test('a conversation GET keeps the original body and emits local, deduplicated history only',async()=>{
  const url='/backend-api/conversation/alpha',page=snapshot();
  const {win,outputs,calls}=makeWindow(new Map([[url,page]]));
  const original=await win.fetch(url);assert.deepEqual(await original.json(),page);
  await wait();assert.equal(calls.length,1);assert.equal(outputs.length,2);
  const ledger=new Ledger('/c/alpha');
  for(const entry of [...outputs,...outputs])ledger.update(entry);
  assert.equal(ledger.rows().length,2);
  const live={...outputs[0].record,key:'actual',mode:'sse',requested:selected};
  ledger.update({...outputs[0],record:live});
  assert.equal(ledger.current().key,'actual');assert.equal(ledger.rows().length,2);
  ledger.switch('/c/beta');assert.equal(ledger.current(),null);
  ledger.switch('/c/alpha');ledger.clear();
  for(const entry of outputs)ledger.update(entry);
  assert.equal(ledger.current(),null);
});
test('history ignores search, list and unrelated domains',()=>{
  for(const url of ['/backend-api/conversations','/backend-api/conversation/a/files','/backend-api/list/alpha',
      'https://example.org/backend-api/conversation/alpha'])assert.equal(detailId(url,{},origin),'');
  assert.equal(detailId('/backend-api/conversation/alpha',{method:'POST'},origin),'');
  assert.equal(detailId(new Request(origin+'/backend-api/conversation/alpha?limit=2'),{},origin),'alpha');
});
