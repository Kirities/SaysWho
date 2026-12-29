import {id, clean, model} from './model.js';
import {decoder,eventReader,requestInfo,socketItems,urlFor} from './stream.js';

export const eventKey = 'sayswho-route-report-v1';
export const chatFromPath = path => id(path.match(/(?:^|\/)c\/([a-zA-Z0-9_-]+)(?:[/?#]|$)/)?.[1]);
const idleLimit = 10 * 60 * 1000;
const maxBytes = 3 * 1024 * 1024;
function noteAdding(values, value) {
  if (!value || values.length >= 5 || values.includes(value)) return false;
  values.push(value); return true;
}
export function captureBook(output, clock = Date.now) {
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
      message:'',lastAt:at, data:{key,at,phase:'running',mode:'http',
        task:data.task,requested:data.requested,effort:data.effort,server:[],header:[],resolved:[],label:''}};
    active.set(key,t); publish(t);
    return t;
  }
  function mergeRequest(t,info) {
    if (!active.has(t.data.key)) return;
    t.data.requested ||= info.requested;
    t.data.effort ||= info.effort;
    t.data.task ||= info.task;
    t.cid ||= info.cid; t.input ||= info.input; t.request ||= info.request;
    publish(t);
  }
  function apply(t, event, transport) {
    if (!active.has(t.data.key)) return;
    if (event.cid && t.cid && t.cid !== event.cid) {
      if (transport !== 'ws') t.data.incomplete = true;
      return;
    }
    t.lastAt = clock();
    t.cid ||= event.cid;
    t.request ||= event.request;
    if (event.handoff) { t.data.phase = 'handoff'; t.topic ||= event.topic; t.handoff = true; }
    if (event.error) { finish(t,'failed'); return; }
    if (event.end) t.final = true;
    if (event.message) t.message = event.message;
    if (event.label) t.data.label = event.label;
    if (event.automatic) t.data.automatic = true;
    if (event.issue) t.data.incomplete = true;
    noteAdding(t.data.header,event.header);
    noteAdding(t.data.server,event.server);
    noteAdding(t.data.resolved,event.resolved);
    if (transport === 'ws') {
      t.data.mode = 'ws';
      if (!event.handoff) t.data.phase = 'running';
    } else if (t.data.mode !== 'ws') t.data.mode = transport;
    publish(t);
  }
  function endHTTP(t, err) {
    if (!active.has(t.data.key)) return;
    if (err) { finish(t,err); return; }
    if (t.handoff && !t.final) return;
    finish(t);
  }
  function socket(text) {
    if (!active.size) return;
    for (const item of socketItems(text)) {
      let parser = item.topic ? seenTopics.get(item.topic) : undefined;
      if (!parser) {
        const events = [];
        const parse = decoder(s => events.push(s),() => events.push({issue:true}));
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
        // A conversation may have several turns or branches. Never match on time
        // or conversation ID alone, even if only one local fetch is pending.
        return (t.topic && t.topic === item.topic) || events.some(e =>
          (t.input && (t.input === e.parent || t.input === e.user)) ||
          (t.request && t.request === e.request) || (t.message && t.message === e.message));
      });
      if (matches.length !== 1) { events.length=0; continue; }
      const t = matches[0];
      if (item.topic) t.topic ||= item.topic;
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
  return {start, mergeRequest, apply, finish, endHTTP, socket, expire, count:() => active.size};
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
async function observeStream(book,t,response) {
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
  const parse = decoder(e => book.apply(t,e,mode), () => book.apply(t,{issue:true},mode));
  if (json) {
    const text = await bodyText(clone.body,maxBytes);
    if (!text) book.finish(t,'partial');
    else {
      try { parse.read(JSON.parse(text)); } catch { book.finish(t,'partial'); }
      book.endHTTP(t);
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
    events.push(utf.decode()); events.end(); book.endHTTP(t);
  } finally { t.cancel = undefined; reader.releaseLock(); }
}

export function observe(win, output) {
  const book = captureBook(output);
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
      if (!urlFor(request,options,win.location.origin)) return Reflect.apply(target,self,args);
      let data, t;
      try {
        data = readInput(request,options);
        t = book.start(data || {},win.location.pathname);
        schedule();
        if (data instanceof Promise) data.then(d => book.mergeRequest(t,d)).catch(()=>{});
      } catch { /* Never block or retry the page's request if observation fails. */ }
      let original;
      try { original = Reflect.apply(target,self,args); }
      catch (err) { if (t) book.finish(t,'failed'); throw err; }
      if (t) original.then(response => observeStream(book,t,response),
        error => book.finish(t,error?.name === 'AbortError' ? 'cancelled' : 'failed'))
        .catch(e => book.endHTTP(t,e?.name === 'AbortError' ? 'cancelled' : 'partial'));
      return original;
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
