import test from 'node:test';
import assert from 'node:assert/strict';
import {decoder} from '../src/stream.js';
import {captureBook} from '../src/watch.js';
import {clean,overview,result,receipt} from '../src/model.js';
import {Ledger} from '../src/ledger.js';
import {instruction} from '../src/declaration.js';
import {savedReplies} from '../src/saved.js';

const request='gpt-6.3-astra-wm',alternate='gpt-6';
const data={server_ste_metadata:{model_slug:request,resolved_model_slug:alternate,harness:'Harmony'}};
const answer={id:'reply',author:{role:'assistant'},metadata:{model_slug:request}};
const row=changes=>clean({phase:'complete',mode:'sse',key:'key',requested:request,...changes});
function observe() {
  const log=[];
  const book=captureBook(v=>log.push(JSON.parse(v)));
  const turn=book.start({requested:request,cid:'chat',exchange:'ex',request:'req'},'/c/chat');
  const parser=decoder(e=>book.apply(turn,e,'sse'),()=>book.apply(turn,{issue:true},'sse'),()=>true);
  return {parser,turn,book,finish(){book.endHTTP(turn);return log.at(-1).record;}};
}
const cases=[
  ['top-level turn_analytics',{turn_analytics:data}],
  ['typed event',{type:'turn_analytics',...data}],
  ['typed metadata',{type:'turn_analytics',metadata:data}],
  ['typed payload',{type:'turn_analytics',data}],
  ['nested message',{message:{...answer,metadata:{turn_analytics:data}}}],
  ['final event',{type:'turn_complete',turn_analytics:data}],
  ['nested server wrapper',{turn_analytics:{server_ste_metadata:{metadata:data.server_ste_metadata}}}]
];
for(const [label,packet] of cases)test('matched nested summary • '+label,()=>{
  const {parser,finish}=observe();
  parser.read(packet);
  const r=finish();
  assert.deepEqual(r.turnServer,[request]);
  assert.deepEqual(r.turnResolved,[alternate]);
  assert.equal(r.runtime,'Harmony');
  assert.equal(result(r).alert,true);
  assert.deepEqual(receipt(r).turn_resolved_model_slug,[alternate]);
  assert.deepEqual(receipt(r).resolved_model_slug,[]);
  assert.deepEqual(overview([r]),{total:1,routed:1,changed:1,agree:0,paired:0});
});
test('relative delta paths can carry nested server labels',()=>{
  const {parser,finish}=observe();
  parser.read({o:'add',p:'',v:{message:answer},c:4},'delta');
  parser.read({o:'patch',p:'/message/metadata/turn_analytics',v:[
    {o:'add',p:'/server_ste_metadata/model_slug',v:request},
    {o:'add',p:'/server_ste_metadata/resolved_model_slug',v:alternate}
  ]},'delta');
  const r=finish();
  assert.deepEqual(r.turnResolved,[alternate]);
  assert.deepEqual(r.turnServer,[request]);
  assert.equal(result(r).alert,true);
});
test('turn summaries reject foreign IDs, tools, hidden steps and generated examples',()=>{
  const {parser,finish}=observe();
  parser.read({message:answer});
  for(const key of ['conversation_id','turn_exchange_id','request_id','assistant_message_id']) {
    parser.read({turn_analytics:{...data,[key]:'other'}});
    parser.read({conversation_id:'chat',turn_exchange_id:'ex',request_id:'req',turn_analytics:{
      server_ste_metadata:{...data.server_ste_metadata,[key]:'other'}}});
  }
  for(const info of [{recipient:'browser'},{channel:'analysis'},{author:{role:'tool'}},{author:{role:'user'}},{author:{role:'system'}}]){
    parser.read({message:{...answer,...info,metadata:{turn_analytics:data}},turn_analytics:data});
  }
  parser.read({message:{...answer,metadata:{turn_analytics:data,is_visually_hidden_from_conversation:true}}});
  parser.read({message:{...answer,content:{parts:[JSON.stringify({turn_analytics:data})]}}});
  const r=finish();
  assert.deepEqual(r.turnResolved,[]);
  assert.deepEqual(r.turnServer,[]);
  assert.equal(result(r).alert,false);
});
test('nested and direct resolution must not contradict each other',()=>{
  const {parser,finish}=observe();
  parser.read({type:'server_ste_metadata',metadata:{resolved_model_slug:request}});
  parser.read({type:'turn_analytics',data});
  const r=finish();
  assert.equal(result(r).code,'conflict');assert.equal(result(r).alert,false);
});
test('an automatic selection carried only by a nested event still suppresses differences',()=>{
  const {parser,finish}=observe();
  parser.read({turn_analytics:{...data,did_auto_switch_to_reasoning:true}});
  assert.equal(result(finish()).code,'auto');
});
test('a live summary does not get silently replaced by a historical route',()=>{
  const ledger=new Ledger('/c/chat');
  ledger.update({record:row({turnResolved:[alternate]}),message:'reply',cid:'chat'});
  assert.equal(ledger.update({record:row({mode:'saved',key:'saved',resolved:[request]}),message:'reply',cid:'chat'}),null);
  assert.equal(result(ledger.current()).value,alternate);
});
test('completed response objects are recognized without a stream wrapper',()=>{
  const {parser,finish}=observe();
  parser.read({object:'response',model:alternate,status:'completed',output:[]});
  const r=finish();
  assert.equal(result(r).code,'different');
  assert.equal(result(r).source,'completed');
  const untrusted=observe();
  untrusted.parser.read({object:'response',model:alternate,status:'completed',author:{role:'tool'},output:[]});
  assert.equal(result(untrusted.finish()).code,'unknown');
});
test('an echoed server value cannot hide a differing reply label',()=>{
  for(const changes of [{server:[request],label:alternate},{turnServer:[request],pageLabel:alternate},{header:[request],label:alternate}]){
    const r=result(row(changes));
    assert.equal(r.code,'labelDiff');
    assert.equal(r.value,alternate);
    assert.equal(r.alert,false);
  }
  assert.equal(result(row({resolved:[request],label:alternate})).code,'mixed');
  assert.equal(result(row({server:[request],header:[alternate],reported:request,ask:'auto'})).code,'conflict');
});

function convo(prompt='Which model answered?',ending='GPT-6',metadata={}) {
  return {conversation_id:'chat',current_node:'a',mapping:{
    u:{id:'u',message:{id:'user',author:{role:'user'},content:{parts:[prompt]}}},
    a:{id:'a',parent:'u',message:{...answer,metadata,status:'finished_successfully',content:{parts:[ending]}}}
  }};
}
test('saved questions recover a self-report without a route or an invented request',()=>{
  const saved=savedReplies(convo('你是什么模型？','我是 GPT-6。'),'chat');
  assert.equal(saved.length,1);
  const [entry]=saved;
  assert.equal(entry.record.requested,'');
  assert.equal(result(entry.record).code,'savedClaim');
  assert.equal(result(entry.record).value,alternate);
  assert.equal(entry.record.ask,'manual');
  assert.equal(result(entry.record).alert,false);
});
test('an exact previous automatic question needs the tagged last line',()=>{
  for(const line of Object.values(instruction)){
    const prompt='PRIVATE_QUESTION\n\n'+line;
    const snap=convo(prompt,'PRIVATE_ANSWER\nSaysWho: GPT-6',{turn_analytics:data,requested_model_slug:request});
    const [entry]=savedReplies(snap,'chat');
    assert.equal(entry.record.ask,'auto');
    assert.equal(entry.record.reported,alternate);
    assert.equal(result(entry.record).code,'savedDiff');
    assert.equal(overview([entry.record]).agree,1);
    assert.doesNotMatch(JSON.stringify(entry),/PRIVATE_|unknown|请在回复/);
    assert.equal(savedReplies(convo(prompt,'GPT-6'),'chat').length,0);
  }
});
test('a saved claim never crosses branches, prior public replies, hidden asks or malformed ancestry',()=>{
  for(const change of [
    page=>{page.mapping.a.parent='bad';},
    page=>{page.mapping.u.message.metadata={is_visually_hidden_from_conversation:true};},
    page=>{page.mapping.u.message.content.parts=['Help me write a letter.'];},
    page=>{page.mapping.u.id='not-this-node';},
    page=>{page.mapping.a.message.parent_id='unrelated';},
    page=>{page.mapping.a.parent='a';},
    page=>{page.mapping.a.parent='blocked';page.mapping.blocked={id:'blocked',parent:'u',message:{...answer,id:'b',metadata:{},content:{parts:['Earlier message.']}}};}
  ]){
    const page=convo();change(page);
    assert.deepEqual(savedReplies(page,'chat'),[]);
  }
});
test('an intervening tool is skipped while matching a saved question',()=>{
  const page=convo('Tell me your model ID.','GPT-6');
  page.mapping.tools={parent:'u',message:{id:'tools',author:{role:'tool'},content:{parts:['GPT-5']}}};
  page.mapping.a.parent='tools';
  const [entry]=savedReplies(page,'chat');
  assert.equal(entry.record.reported,alternate);
  assert.equal(result(entry.record).code,'savedClaim');
});
test('reopening a chat fills a missing live self-report only for a previously asked turn',()=>{
  for(const ask of ['manual','auto','']){
    const ledger=new Ledger('/c/chat');
    const prompt=ask==='auto'?'Question\n\n'+instruction.en:'Which model answered?';
    const [saved]=savedReplies(convo(prompt,'SaysWho: GPT-6',{resolved_model_slug:alternate}),'chat');
    ledger.update({record:row({ask,resolved:[alternate]}),message:'reply',cid:'chat'});
    ledger.update(saved);
    assert.equal(ledger.rows().length,1);
    assert.equal(ledger.current().reported,ask?alternate:'');
    assert.equal(ledger.update(saved),null);
  }
});
