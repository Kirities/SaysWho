import {id, clean, model} from './model.js';
import {decoder,eventReader,requestInfo,socketItems,urlFor} from './stream.js';
import {detailId,savedReplies} from './saved.js';
import {prepare,declarationAtEnd} from './declaration.js';

export const eventKey = 'sayswho-route-report-v1';
export const askKey = 'sayswho-ask-mode-v1';
const readsTail=t=>t.data.ask==='auto' || t.data.ask==='manual';
export const chatFromPath = path => id(path.match(/(?:^|\/)c\/([a-zA-Z0-9_-]+)(?:[/?#]|$)/)?.[1]);
const idleLimit = 10 * 60 * 1000;
const maxBytes = 3 * 1024 * 1024;
function noteAdding(values, value) {
  if (!value || values.length >= 5 || values.includes(value)) return false;
  values.push(value); return true;
}
export function captureBook(output, clock = Date.now, origin='') {
  const active = new Map();
  const seenTopics = new Map();
  function publish(t) {
    const record = clean(t.data);
    if (!record) return;
    const value = JSON.stringify({record, cid:t.cid, message:t.message});
    if (value === t.last) return;
    t.last = value;
    output(value);
  }
  function finish(t,phase = 'complete') {
    if (!active.has(t.data.key)) return;
    t.data.phase = phase;
    if (phase==='complete' && readsTail(t)) t.data.reported=declarationAtEnd(t.tail,t.data.ask);
    t.tail='';
    active.delete(t.data.key);
    t.cancel?.(); t.cancel = undefined;
    publish(t);
    if (t.topic) seenTopics.delete(t.topic);
    if (!active.size) seenTopics.clear();
  }
  function start(data, path, key = crypto.randomUUID()) {
    if (active.size >= 16) finish(active.values().next().value,'partial');
    const at = clock();
    const t = {input:data.input, cid:data.cid || chatFromPath(path), request:data.request, topic:'',
      exchange:data.exchange,working:data.working,resume:'',echo:data.echo,
      message:'',lastAt:at,tail:'', data:{key,at,phase:'running',mode:'http',ask:data.ask,
        task:data.task,requested:data.requested,effort:data.effort,server:[],header:[],completed:[],resolved:[],
        turnResolved:[],turnServer:[],inputRoutes:[],label:''}};
    active.set(key,t); publish(t);
    return t;
  }
  function mergeRequest(t,info) {
    if (!active.has(t.data.key)) return;
    t.data.requested ||= info.requested;
    t.data.effort ||= info.effort;
    t.data.task ||= info.task;
    t.data.ask ||= info.ask;
    t.cid ||= info.cid; t.input ||= info.input; t.request ||= info.request;
    t.exchange ||= info.exchange; t.working ||= info.working;
    t.echo ||= info.echo;
    if (t.pending && !t.echo && t.pending.user===t.input) noteAdding(t.data.inputRoutes,t.pending.route);
    t.pending=null;
    publish(t);
  }
  function apply(t, event, transport) {
    if (!active.has(t.data.key)) return;
    if (event.summary && ['request','exchange','working','message','cid'].some(k=>event[k] && t[k] && event[k]!==t[k]))return;
    if (event.cid && t.cid && t.cid !== event.cid) {
      if (transport !== 'ws') t.data.incomplete = true;
      return;
    }
    t.lastAt = clock();
    t.cid ||= event.cid;
    t.request ||= event.request;
    t.exchange ||= event.exchange; t.working ||= event.working;
    if (event.handoff) {
      t.data.phase = 'handoff'; t.topic ||= event.topic; t.handoff = true;
      if (typeof event.resume==='string' && event.resume.length<=2048 && origin) {
        try {
          const url=new URL(event.resume,origin);
          if (url.origin===origin && /^\/backend-(api|anon)\//.test(url.pathname)) t.resume=url.href;
        } catch {}
      }
    }
    if (event.error) { finish(t,'failed'); return; }
    if (event.end) t.final = true;
    if (event.message && event.message!==t.message) {t.message = event.message;t.tail='';}
    if (typeof event.tail==='string') {
      if (readsTail(t)) t.tail=event.append?(t.tail+event.tail).slice(-480):event.tail.slice(-480);
      return;
    }
    if (event.label) t.data.label = event.label;
    if (event.created) t.data.created = event.created;
    if (event.runtime) t.data.runtime=event.runtime;
    if (event.inputRoute && event.user && !t.echo) {
      if (event.user===t.input) noteAdding(t.data.inputRoutes,event.inputRoute);
      else if (!t.input && t.inputReady) t.pending={user:event.user,route:event.inputRoute};
    }
    if (event.savedDefault) t.data.savedDefault=event.savedDefault;
    if (event.serverRequest) t.data.serverRequest=event.serverRequest;
    noteAdding(t.data.completed,event.completed);
    if (event.automatic) t.data.automatic = true;
    if (event.issue) t.data.incomplete = true;
    noteAdding(t.data.header,event.header);
    noteAdding(t.data.server,event.server);
    noteAdding(t.data.resolved,event.resolved);
    noteAdding(t.data.turnServer,event.turnServer);
    noteAdding(t.data.turnResolved,event.turnResolved);
    if (transport === 'ws') {
      t.data.mode = 'ws';
      if (!event.handoff) t.data.phase = 'running';
    } else if (t.data.mode !== 'ws') t.data.mode = transport;
    publish(t);
  }
  function endHTTP(t, err, continuation=false) {
    if (!active.has(t.data.key)) return;
    if (err) { finish(t,err); return; }
    if (t.handoff && !t.final && !continuation) return;
    finish(t);
  }
  function resume(input,init) {
    if (!origin || !active.size) return;
    try {
      const req=input instanceof Request;
      const method=(init?.method ?? (req ? input.method : 'GET')).toUpperCase();
      if (!['GET','POST'].includes(method)) return;
      const url=new URL(req?input.url:input,origin);
      const matches=[...active.values()].filter(t=>t.handoff && t.resume===url.href);
      if (matches.length!==1) return;
      const t=matches[0];t.resume='';return t;
    } catch {}
  }
  function socket(text) {
    if (!active.size) return;
    for (const item of socketItems(text)) {
      let parser = item.topic ? seenTopics.get(item.topic) : undefined;
      if (!parser) {
        const events = [];
        const parse = decoder(s => events.push(s),() => events.push({issue:true}),()=>[...active.values()].some(readsTail));
        parser = {events,parse};
        if (item.topic) {
          if (seenTopics.size >= 32) seenTopics.delete(seenTopics.keys().next().value);
          seenTopics.set(item.topic,parser);
        }
      }
      const {events,parse} = parser;
      events.length = 0;
      const input = item.text.trimStart();
      if (input.startsWith('{') || input === '[DONE]') parse.accept(input);
      else { const reader = eventReader(parse.accept,parse.issue); reader.push(input); reader.end(); }
      const matches = [...active.values()].filter(t => {
        if (item.cid && t.cid && t.cid !== item.cid) return false;
        if (t.cid && events.some(e => e.cid && e.cid !== t.cid)) return false;
        if (t.topic && item.topic && t.topic !== item.topic) return false;
        const coordinates=[item,...events];
        for (const k of ['exchange','working']) {
          if (t[k] && coordinates.some(e=>e[k] && e[k]!==t[k])) return false;
        }
        // A conversation may have several turns or branches. Never match on time
        // or conversation ID alone, even if only one local fetch is pending.
        return (t.topic && t.topic === item.topic) ||
          coordinates.some(e => (t.exchange && t.exchange===e.exchange) || (t.working && t.working===e.working)) ||
          events.some(e =>
          (t.input && (t.input === e.parent || t.input === e.user)) ||
          (t.request && t.request === e.request) || (t.message && t.message === e.message));
      });
      if (matches.length !== 1) { events.length=0; continue; }
      const t = matches[0];
      if (item.topic) t.topic ||= item.topic;
      t.exchange ||= item.exchange;
      t.working ||= item.working;
      for (const event of events) apply(t,event,'ws');
      if (events.some(e => e.end || e.done)) {
        if (item.topic) seenTopics.delete(item.topic);
        finish(t);
      }
      events.length = 0;
    }
  }
  function expire() {
    for (const t of active.values()) if (clock() - t.lastAt >= idleLimit) finish(t,'timeout');
  }
  return {start, mergeRequest, apply, finish, endHTTP, resume, socket, expire, count:() => active.size};
}

async function bodyText(stream,limit) {
  if (!stream) return '';
  const reader = stream.getReader();
  let text = '', size = 0, utf = new TextDecoder();
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) return text + utf.decode();
      if ((size += value.byteLength) > limit) { reader.cancel().catch(()=>{}); return ''; }
      text += utf.decode(value,{stream:true});
    }
  } finally { reader.releaseLock(); }
}
function readInput(input,init) {
  const v = init?.body;
  if (typeof v === 'string') return requestInfo(v);
  if (v instanceof Blob && v.size <= maxBytes) return v.text().then(requestInfo);
  if ((v instanceof ArrayBuffer || ArrayBuffer.isView(v)) && v.byteLength <= maxBytes)
    return requestInfo(new TextDecoder().decode(v));
  if (v == null && input instanceof Request && !input.bodyUsed && input.body) {
    return bodyText(input.clone().body,maxBytes).then(requestInfo);
  }
  return {};
}
async function observeStream(book,t,response,continuation=false) {
  if (!response.ok) { book.finish(t,'failed'); return; }
  const type = (response.headers.get('content-type') || '').toLowerCase();
  const json = type.includes('application/json') && !type.includes('ndjson');
  const mode = json ? 'json' : 'sse';
  if ((!json && type && !type.includes('text/event-stream') && !type.includes('text/plain')) || !response.body) {
    book.finish(t,'partial'); return;
  }
  // Optional transport labels. Never enumerate headers or touch credentials.
  for (const field of ['openai-model','x-openai-model']) {
    const v = model(response.headers.get(field));
    if (v) book.apply(t,{header:v},mode);
  }
  const clone = response.clone();
  const parse = decoder(e => book.apply(t,e,mode), () => book.apply(t,{issue:true},mode),()=>readsTail(t));
  if(t.inputReady) await t.inputReady;
  if (json) {
    const text = await bodyText(clone.body,maxBytes);
    if (!text) book.finish(t,'partial');
    else {
      try { parse.read(JSON.parse(text)); } catch { book.finish(t,'partial'); }
      await t.inputReady;
      book.endHTTP(t,undefined,continuation);
    }
    return;
  }
  const reader = clone.body.getReader(), utf = new TextDecoder();
  const events = eventReader(parse.accept,parse.issue);
  t.cancel = () => { try { reader.cancel().catch(()=>{}); } catch {} };
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      t.lastAt = Date.now();
      events.push(utf.decode(chunk.value,{stream:true}));
    }
    events.push(utf.decode()); events.end();
    await t.inputReady;
    book.endHTTP(t,undefined,continuation);
  } finally { t.cancel = undefined; reader.releaseLock(); }
}

// Preserve the caller's arguments and the original promise on the passive path.
// For an opted-in turn build a fresh body. A failure to inspect never retries a send.
function preparedInput(request,options) {
  const raw=options?.body;
  const convert=(text,encode=x=>x)=>{
    const {info,text:changed}=prepare(text,requestInfo,true);
    return {info,body:changed===undefined?undefined:encode(changed)};
  };
  if(typeof raw==='string')return convert(raw);
  if(raw instanceof Blob && raw.size<=maxBytes)
    return raw.text().then(text=>convert(text,s=>new Blob([s],{type:raw.type})));
  if((raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) && raw.byteLength<=maxBytes)
    return convert(new TextDecoder('utf-8',{fatal:true}).decode(raw),s=>new TextEncoder().encode(s));
  if(raw==null && request instanceof Request && request.body && !request.bodyUsed)
    return bodyText(request.clone().body,maxBytes).then(text=>convert(text));
  return {info:{}};
}

export function observe(win, output, autoAsk=()=>false) {
  const book = captureBook(output,Date.now,win.location.origin);
  let ticker = 0;
  function schedule() {
    if (!ticker) ticker = win.setInterval(() => {
      book.expire();
      if (!book.count()) { win.clearInterval(ticker); ticker = 0; }
    },15000);
  }
  const oldFetch = win.fetch;
  win.fetch = new Proxy(oldFetch,{
    apply(target,self,args) {
      const [request,options] = args;
      const continued=book.resume(request,options);
      if (!continued && !urlFor(request,options,win.location.origin)) {
        const cid=detailId(request,options,win.location.origin);
        const promise=Reflect.apply(target,self,args);
        if (cid) promise.then(async response=>{
          if (!response.ok || !response.headers.get('content-type')?.includes('application/json') ||
              Number(response.headers.get('content-length'))>maxBytes) return;
          const text=await bodyText(response.clone().body,maxBytes);
          if (!text) return;
          for(const packet of savedReplies(JSON.parse(text),cid)) output(JSON.stringify(packet));
        }).catch(()=>{});
        return promise;
      }
      const path=win.location.pathname;
      function send(prepared) {
        let t,actual=args;
        try {
          const data=continued ? {} : prepared?.info ?? readInput(request,options);
          if(prepared?.body!==undefined) actual=[request,{...options,body:prepared.body}];
          t = continued || book.start(data || {},path);
          schedule();
          if (data instanceof Promise) t.inputReady=data.then(d => book.mergeRequest(t,d)).catch(()=>{});
        } catch { /* Observation must not prevent a normal send. */ }
        let original;
        try { original=Reflect.apply(target,self,actual); }
        catch(err){ if(t)book.finish(t,'failed');throw err; }
        if (t) original.then(response=>observeStream(book,t,response,!!continued),
          error=>book.finish(t,error?.name==='AbortError'?'cancelled':'failed'))
          .catch(e=>book.endHTTP(t,e?.name==='AbortError'?'cancelled':'partial'));
        return original;
      }
      let prepared;
      try { if(!continued && autoAsk()===true)prepared=preparedInput(request,options); } catch {}
      return prepared instanceof Promise ? prepared.then(send,()=>send()) : send(prepared);
    }
  });
  const oldWS = win.WebSocket;
  if (typeof oldWS === 'function') win.WebSocket = new Proxy(oldWS,{
    construct(target,args,newTarget) {
      const socket = Reflect.construct(target,args,newTarget);
      try {
        const host = new URL(socket.url).hostname;
        if (host === 'chatgpt.com' || host.endsWith('.chatgpt.com') ||
          host === 'ws.openai.com' || host === 'chat.openai.com' || host === 'websockets.openai.com')
          socket.addEventListener('message',ev => { try { book.socket(ev.data); } catch {} });
      } catch {}
      return socket;
    }
  });
}
