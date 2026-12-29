import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eventReader,decoder,requestInfo,socketItems,MAX_EVENT,urlFor} from '../src/stream.js';
import {captureBook,observe} from '../src/watch.js';
import {result} from '../src/model.js';

const a='gpt-6.3-astra-wm',b='gpt-6',c='gpt-6.2-sol';
const msg=(role,meta={},extras={})=>({message:{id:'a1',author:{role},metadata:meta,...extras}});
const asSSE=(obj,evt='')=>(evt?'event: '+evt+'\r\n':'')+'data: '+JSON.stringify(obj)+'\r\n\r\n';
const server=values=>({type:'server_ste_metadata',metadata:values});
const ws=(topic,text,extra={})=>JSON.stringify([{topic_id:topic,...extra,payload:{payload:{encoded_item:text}}}]);
function pipeline() {
  const sent=[];
  let now=Date.now()-100;
  const book=captureBook(raw=>sent.push(JSON.parse(raw)),()=>now);
  const turn=book.start({requested:a,input:'uA',cid:'conv'},'/c/conv','test-a');
  const d=decoder(e=>book.apply(turn,e,'sse'),()=>book.apply(turn,{issue:true},'sse'));
  const r=eventReader(d.accept,d.issue);
  return {book,sent,turn,d,r,finish(){r.end();book.endHTTP(turn);return sent.at(-1).record;},
    advance(ms){now+=ms;book.expire();}};
}
test('restrict to first-party conversation generation POSTs',()=>{
 const root='https://chatgpt.com';
 for (const p of ['/backend-api/f/conversation','/backend-api/conversation','/backend-anon/f/conversations','/backend-api/f/conversations/?x=y'])
   assert.ok(urlFor(p,{method:'post'},root));
 for (const p of ['https://example.org/backend-api/f/conversation','/backend-api/f/conversation/prepare','/backend-api/f/conversation/123','/backend-api/sentinel','/backend-api/f/conversations/recent','/api/responses'])
   assert.equal(urlFor(p,{method:'POST'},root),null);
 assert.equal(urlFor('/backend-api/f/conversation',{},root),null);
 assert.ok(urlFor(new Request(root+'/backend-api/f/conversation',{method:'POST'}),null,root));
});
test('request parser whitelists effort, reply anchor and task flags',()=>{
 const info=requestInfo(JSON.stringify({model:a,thinking_effort:'high',conversation_id:'conv',messages:[
   {id:'u',author:{role:'user'},metadata:{system_hints:['plugin:connector_openai_deep_research']},content:{parts:['NEVER_KEEP']}}],auth:'NEVER_KEEP'}));
 assert.equal(info.task,true);assert.equal(info.requested,a);assert.equal(info.input,'u');assert.equal(info.effort,'high');
 assert.doesNotMatch(JSON.stringify(info),/NEVER_KEEP/);
 assert.deepEqual(requestInfo('{'),{});assert.deepEqual(requestInfo(null),{});
 assert.equal(requestInfo({model:a,messages:[{content:'deep_research'}]}).task,false);
});
test('every possible UTF-8 chunk boundary gives the same comparison, irrespective of self-report',()=>{
 const wire=': keepalive\r\n\r\n'+asSSE(msg('assistant',{model_slug:a,resolved_model_slug:b},{content:{parts:['我是 GPT‑6.3 Astra。NEVER_KEEP']}}))
   +asSSE(server({model_slug:a}))+'data: [DONE]';
 const bytes=new TextEncoder().encode(wire);
 for(let index=0;index<bytes.length;index++){
   const pipe=pipeline(),utf=new TextDecoder();
   pipe.r.push(utf.decode(bytes.slice(0,index),{stream:true}));
   pipe.r.push(utf.decode(bytes.slice(index)));
   const final=pipe.finish();
   assert.equal(result(final).code,'different');
   assert.doesNotMatch(JSON.stringify(pipe.sent),/NEVER_KEEP/);
 }
});
test('SSE handles multiline data, comments, empty events, CR and LF',()=>{
 const {r,finish}=pipeline();
 for(const ch of ':ping\r\rdata: {"type":"server_ste_metadata",\r\ndata: "metadata":{"resolved_model_slug":"gpt-6"}}\n\ndata: [DONE]')r.push(ch);
 assert.deepEqual(finish().resolved,[b]);
});
test('assistant prose, tool, user, hidden steps, role-free and fake patches are not evidence',()=>{
 const {r,finish}=pipeline();
 const fake={model_slug:b,resolved_model_slug:b};
 for(const role of ['user','tool','system',null])r.push(asSSE(msg(role,fake)));
 r.push(asSSE(msg('assistant',fake,{recipient:'browser'})));
 r.push(asSSE(msg('assistant',{...fake,is_visually_hidden_from_conversation:true})));
 r.push(asSSE(msg('assistant',{model_slug:a,widget:fake,default_model_slug:b},{content:{parts:[JSON.stringify(server(fake))]}})));
 r.push(asSSE({type:'tool',metadata:fake}));
 r.push(asSSE({p:'/message/content/parts/0',o:'append',v:server(fake)},'delta'));
 r.push(asSSE({v:fake},'delta'));
 r.push(asSSE({p:'/message/metadata/resolved_model_slug',o:'add',v:b,c:99},'delta'));
 const final=finish();assert.deepEqual(final.resolved,[]);assert.deepEqual(final.server,[]);assert.equal(final.label,a);
 assert.equal(result(final).code,'unknown');
});
test('delta v1 channel isolation, relative patch and inherited path',()=>{
 const {r,finish}=pipeline();
 r.push(asSSE('v1','delta_encoding'));
 for(const [i,role] of ['tool','assistant','user'].entries())r.push(asSSE({c:i,o:'add',p:'',v:msg(role)},'delta'));
 r.push(asSSE({p:'/message/metadata',o:'append',v:{resolved_model_slug:c}},'delta'));
 r.push(asSSE({c:0,p:'/message/metadata',o:'append',v:{resolved_model_slug:c}},'delta'));
 r.push(asSSE({c:1,p:'/message/metadata',o:'patch',v:[{p:'/model_slug',o:'add',v:a},{p:'/resolved_model_slug',o:'add',v:b}]},'delta'));
 r.push(asSSE({c:2,p:'',o:'add',v:server({model_slug:a})},'delta'));
 r.push(asSSE({p:'/metadata/model_slug',o:'replace',v:a},'delta'));
 r.push(asSSE({v:a},'delta'));
 const final=finish();assert.deepEqual(final.resolved,[b]);assert.deepEqual(final.server,[a]);assert.equal(final.label,a);
});
test('recover after malformed, unsupported or oversized SSE without a false alert',()=>{
 for(const broken of ['data: BAD\n\n','data: '+'X'.repeat(MAX_EVENT+15)+'\r\n\r\n',asSSE('future','delta_encoding')]){
   const {r,finish}=pipeline();
   for(let i=0;i<broken.length;i+=321)r.push(broken.slice(i,i+321));
   r.push(asSSE(server({resolved_model_slug:b})));
   const final=finish(); assert.equal(final.incomplete,true);assert.equal(result(final).code,'partial');assert.deepEqual(final.resolved,[b]);
 }
});
test('unverified WebSocket frames are never assigned to the latest fetch',()=>{
 const {book,turn,sent}=pipeline();
 book.apply(turn,{handoff:true},'sse');book.endHTTP(turn);
 book.socket(ws('bad',asSSE({conversation_id:'conv',...server({resolved_model_slug:b})})));
 assert.deepEqual(sent.at(-1).record.resolved,[]);
 book.socket(ws('good',asSSE(msg('assistant',{resolved_model_slug:b},{parent_id:'uA'}))));
 assert.equal(result(sent.at(-1).record).code,'liveDiff');
 book.socket(ws('good','data: [DONE]\n\n'));assert.equal(book.count(),0);assert.equal(result(sent.at(-1).record).code,'different');
});
test('interleaved topics stay separate even in the same conversation',()=>{
 const {book,turn,sent}=pipeline();
 const second=book.start({cid:'conv',input:'u2',requested:c},'/c/conv','other');
 for(const t of [turn,second]) {book.apply(t,{handoff:true,topic:'p-'+t.input},'sse');book.endHTTP(t);}
 book.socket(ws('p-uA',asSSE({cid:'conv',conversation_id:'foreign',...server({resolved_model_slug:b})})));
 book.socket(ws('p-u2',asSSE({c:0,p:'',o:'add',v:msg('assistant',{model_slug:c},{id:'m2'})},'delta')));
 book.socket(ws('p-uA',asSSE(server({resolved_model_slug:a}))));
 book.socket(ws('p-u2',asSSE({p:'/message/metadata/resolved_model_slug',o:'add',v:b},'delta')));
 book.socket(ws('p-u2',asSSE({type:'message_stream_complete'})));
 book.socket(ws('p-uA',asSSE({metadata:{type:'message_stream_complete'}})));
 assert.equal(book.count(),0);
 assert.deepEqual(sent.filter(p=>p.record.phase==='complete').map(p=>[p.record.key,p.record.requested,p.record.resolved]),
   [['other',c,[b]],['test-a',a,[a]]]);
});
test('wrong topics and oversized or binary frames are ignored, an idle capture expires',()=>{
 const {book,turn,sent,advance}=pipeline();
 book.apply(turn,{handoff:true,topic:'target'},'sse');book.endHTTP(turn);
 for(const data of ['not json','{"encoded_item":',new Uint8Array(3),ws('target','x'.repeat(MAX_EVENT+1))])assert.deepEqual(socketItems(data),[]);
 book.socket(ws('other',asSSE(msg('assistant',{resolved_model_slug:b},{parent_id:'uA'}))));
 advance(601000);assert.equal(book.count(),0);assert.equal(sent.at(-1).record.phase,'timeout');assert.deepEqual(sent.at(-1).record.resolved,[]);
});
test('intercepted fetch remains the original promise and response, does not consume or reissue',async()=>{
 const wire=asSSE(server({resolved_model_slug:b}));
 const resp=new Response(wire,{headers:{'content-type':'text/event-stream','openai-model':c}});
 let calls=0,params;const promise=Promise.resolve(resp);
 const win={location:new URL('https://chatgpt.com/c/conv'),fetch(...args){calls++;params=args;return promise;},setInterval:()=>1};
 const rows=[];observe(win,txt=>rows.push(JSON.parse(txt).record));
 const args=['/backend-api/f/conversation',{method:'POST',body:JSON.stringify({model:a})}];
 const observed=win.fetch(...args);
 assert.equal(observed,promise);assert.equal(await observed,resp);assert.equal(await resp.text(),wire);
 await new Promise(resolve=>setTimeout(resolve,10));
 assert.deepEqual(params,args);assert.equal(calls,1);
 assert.equal(result(rows.at(-1)).code,'different'); assert.deepEqual(rows.at(-1).header,[c]);
});
test('native fetch failures propagate unchanged and never trigger a mismatch',async()=>{
 const reason=new DOMException('Cancelled','AbortError');
 const win={location:new URL('https://chatgpt.com'),fetch(){return Promise.reject(reason);},setInterval:()=>1};
 const rows=[];observe(win,raw=>rows.push(JSON.parse(raw).record));
 await assert.rejects(win.fetch('/backend-api/conversation',{method:'POST',body:'{}'}),e=>e===reason);
 assert.equal(rows.at(-1).phase,'cancelled');
});
