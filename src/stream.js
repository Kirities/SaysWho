import {effort, id, model} from './model.js';
import {askedForModel} from './declaration.js';

export const MAX_EVENT = 384 * 1024;
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const anchors = v => ({exchange:id(v?.turn_exchange_id),working:id(v?.working_turn_id)});
export function urlFor(input, init, origin) {
  try {
    const isRequest = input instanceof Request;
    const method = (init?.method ?? (isRequest ? input.method : 'GET')).toUpperCase();
    if (method !== 'POST') return null;
    const u = new URL(isRequest ? input.url : input, origin);
    if (u.origin !== origin || !/^\/backend-(?:api|anon)\/(?:f\/)?conversations?\/?$/.test(u.pathname)) return null;
    return u.pathname;
  } catch { return null; }
}
export function requestInfo(body) {
  if (typeof body === 'string') {
    if (body.length > 3 * 1024 * 1024) return {};
    try { body = JSON.parse(body); } catch { return {}; }
  }
  if (!object(body)) return {};
  const msg = Array.isArray(body.messages) ? body.messages.slice(-12).reverse()
    .find(m => !m?.author?.role || m.author.role === 'user') : null;
  const hints=[body.system_hints,msg?.metadata?.system_hints,body.conversation_mode?.kind].flat(1);
  const task=hints.some(v=>typeof v==='string' && /^(?:plugin:connector_openai_)?(?:deep_research|deepresearch|image_generation|imagegen|dall_e|picture_v2)$/.test(v));
  return {...anchors(body),task,echo:!!msg?.metadata?.resolved_model_slug,
    ask:msg?.author?.role==='user' && askedForModel(msg.content?.parts)?'manual':'',
    requested:model(body.model), effort:effort(body.thinking_effort || body.reasoning_effort),
    cid:id(body.conversation_id), input:id(msg?.id), request:id(body.request_id)};
}

// An incremental SSE reader. A single skipped event taints the verdict, not the page.
// CR, LF and CRLF all work even if the separator is split between transport chunks.
export function eventReader(emit, bad) {
  let line = '', data = [], event = '', total = 0, drop = false, afterCR = false;
  function flush() {
    if (data.length && !drop) emit(data.join('\n'), event);
    data = []; event = ''; total = 0; drop = false;
  }
  function finishLine() {
    const part = line;
    line = '';
    if (!part && !drop) { flush(); return; }
    if (drop || part.startsWith(':')) return;
    const split = part.indexOf(':');
    const key = split < 0 ? part : part.slice(0,split);
    const value = split < 0 ? '' : part.slice(split+1).replace(/^ /,'');
    if (key === 'data') data.push(value);
    else if (key === 'event') event = value.slice(0,80);
  }
  function push(s) {
    for (let i=0; i<s.length; i++) {
      const char = s[i];
      if (afterCR && char === '\n') { afterCR = false; continue; }
      afterCR = char === '\r';
      if (afterCR || char === '\n') {
        if (drop) {
          if (line === '') flush();
          else line = '';
        } else finishLine();
      } else if (drop) {
        line = 'x';
      } else if (++total > MAX_EVENT) {
        bad(); drop = true; data = []; line = 'x';
      } else line += char;
    }
  }
  return {push, end() { if (line) finishLine(); flush(); }};
}

// Only inspect schema-defined envelopes. Do not search arbitrary nested JSON,
// message parts, assistant prose, function arguments, or stringified tool output.
const terminals = ['message_stream_complete','stream_complete','conversation_complete','turn_complete'];
const transfers = ['stream_handoff','subscribe_ws_topic','resume_sse_endpoint'];
const allowed = new Set(['model_slug','resolved_model_slug','default_model_slug','requested_model_slug',
  'turn_exchange_id','working_turn_id','request_id','conversation_id','harness','runtime_source',
  'did_auto_switch_to_reasoning','parent_id']);
function runtime(meta) {
  if (meta?.runtime_source==='cca') return 'cca';
  if (meta?.harness==='Harmony' || meta?.harness==='Codex') return meta.harness;
  return '';
}
// A server summary can travel inside turn_analytics instead of its own event.
// Read this path explicitly. Never search the entire event or a text field.
export function turnSummary(summary,base={}) {
  if(!object(summary))return null;
  const ste=summary.server_ste_metadata;
  const data=object(ste?.metadata)?ste.metadata:ste;
  const turnResolved=model(data?.resolved_model_slug);
  const turnServer=model(data?.model_slug);
  const engine=runtime(summary)||runtime(data);
  if(!turnResolved && !turnServer && !engine)return null;
  const match={...base};
  for(const item of [summary,ste,data]){
    if(!object(item))continue;
    const coordinates={...anchors(item),cid:id(item.conversation_id),request:id(item.request_id),
      message:id(item.assistant_message_id)};
    for(const [key,value] of Object.entries(coordinates)){
      if(!value)continue;
      if(match[key] && match[key]!==value)return null;
      match[key]=value;
    }
  }
  return {...match,turnResolved,turnServer,runtime:engine,summary:true,
    automatic:data?.did_auto_switch_to_reasoning===true || summary.did_auto_switch_to_reasoning===true};
}
function nested(summary,emit,base) {
  const observation=turnSummary(summary,base);
  if(observation)emit(observation);
}
function projectMeta(v) {
  if (!object(v)) return {};
  return {model_slug:model(v.model_slug), resolved_model_slug:model(v.resolved_model_slug),
    default_model_slug:model(v.default_model_slug),requested_model_slug:model(v.requested_model_slug),
    turn_exchange_id:id(v.turn_exchange_id),working_turn_id:id(v.working_turn_id),
    harness:v.harness,runtime_source:v.runtime_source,
    request_id:id(v.request_id), conversation_id:id(v.conversation_id),
    parent_id:id(v.parent_id), did_auto_switch_to_reasoning:v.did_auto_switch_to_reasoning === true};
}
function signal(meta, kind, base = {}) {
  const out = {...base, cid:id(meta?.conversation_id) || base.cid,
    request:id(meta?.request_id) || base.request, parent:id(meta?.parent_id) || base.parent};
  if (kind==='user') return {...base,user:base.message,message:'',inputRoute:model(meta?.resolved_model_slug)};
  if (kind === 'assistant' || kind === 'server' || kind === 'route') {
    out.runtime=runtime(meta)||runtime(meta?.turn_analytics);
    out.exchange=id(meta?.turn_exchange_id)||base.exchange;
    out.working=id(meta?.working_turn_id)||base.working;
    out.savedDefault=model(meta?.default_model_slug);
    out.serverRequest=model(meta?.requested_model_slug);
    out.resolved = model(meta?.resolved_model_slug);
    out.automatic = meta?.did_auto_switch_to_reasoning === true;
    if (kind === 'server') out.server = model(meta?.model_slug);
    if (kind === 'assistant') out.label = model(meta?.model_slug);
  }
  return out;
}
function publicReply(m) {
  return m?.author?.role==='assistant' && (!m.recipient || m.recipient==='all') &&
    (!m.channel || m.channel==='final') && m.metadata?.is_visually_hidden_from_conversation!==true &&
    (!m.content?.content_type || ['text','multimodal_text'].includes(m.content.content_type));
}
function envelope(payload, emit, eventName = '', readTail=false) {
  if (!object(payload)) return;
  const type = typeof payload.type === 'string' ? payload.type : eventName;
  const base = {...anchors(payload),cid:id(payload.conversation_id), request:id(payload.request_id)};
  const attributed=payload.message || (payload.author?payload:null);
  const canUseSummary=!attributed || publicReply(attributed);
  if(canUseSummary) {
    const context=attributed?{...base,message:id(attributed.id)}:base;
    nested(payload.turn_analytics,emit,context);
    if(!payload.author)nested(payload.metadata?.turn_analytics,emit,context);
  }
  if (type==='turn_analytics') {
    if(canUseSummary) {
      nested(payload,emit,base);
      nested(payload.metadata,emit,base);
      nested(payload.data,emit,base);
    }
    return;
  }
  if (type==='response.failed' || type==='response.incomplete' || type==='response.cancelled') {
    emit({...base,error:true});return;
  }
  const responseObject=!type && payload.object==='response' && payload.status==='completed' &&
    !payload.author && !payload.message && !payload.content && Array.isArray(payload.output);
  if (responseObject || ['response.created','response.completed','response.done'].includes(type)) {
    const response=responseObject?payload:payload.response;
    if (!object(response) || response.error || (response.status && !['completed','in_progress','queued'].includes(response.status))) {
      emit({...base,issue:true});return;
    }
    const field=type==='response.created'?'created':'completed';
    if (field==='completed' && response.status && response.status!=='completed') {
      emit({...base,issue:true});return;
    }
    if (readTail && field==='completed' && Array.isArray(response.output)) {
      const last=response.output.slice(-24).reverse().find(v=>v?.type==='message' && v.role==='assistant' &&
        (!v.status || v.status==='completed') && (!v.channel || v.channel==='final') &&
        (!v.recipient || v.recipient==='all') && !v.metadata?.is_visually_hidden_from_conversation);
      const part=Array.isArray(last?.content)?last.content.at(-1):null;
      if (part?.type==='output_text' && typeof part.text==='string')
        emit({...base,message:id(last.id),tail:part.text.slice(-480),append:false});
    }
    emit({...base,[field]:model(response.model),end:field==='completed'});
    return;
  }
  if (transfers.includes(type)) {
    const topic = id(payload.topic_id || payload.topic || payload.data?.topic_id);
    emit({...base,handoff:true,topic,resume:type==='resume_sse_endpoint' ? (payload.endpoint || payload.url) : undefined});
    if (Array.isArray(payload.options)) for (const item of payload.options.slice(0,8)) {
      if (item?.type === 'subscribe_ws_topic') emit({...base,handoff:true,topic:id(item.topic_id)});
      if (item?.type === 'resume_sse_endpoint') emit({...base,handoff:true,resume:item.endpoint || item.url});
    }
    return;
  }
  if (terminals.includes(type) || (!type && terminals.includes(payload.metadata?.type))) { emit({...base,end:true}); return; }
  if (type === 'error' || payload.error) { emit({...base,error:true}); return; }
  if (type === 'server_ste_metadata') {
    emit(signal(payload.metadata || payload, 'server', base));
    if (payload.metadata && payload.resolved_model_slug) emit(signal(payload,'route',base));
    return;
  }
  if (object(payload.server_ste_metadata)) {
    const v = payload.server_ste_metadata;
    emit(signal(v.metadata || v,'server',base));
  }
  if (payload.resolved_model_slug && !payload.author && !payload.content &&
      (!type || ['delta','model','metadata','message','model_resolved','response'].includes(type)))
    emit(signal(payload,'route',base));
  if (payload.metadata?.resolved_model_slug && !payload.author && !payload.content &&
      (!type || ['delta','model','metadata','message','model_resolved','response'].includes(type)))
    emit(signal(payload.metadata,'route',base));
  const msgs = Array.isArray(payload.messages) ? payload.messages.slice(-24)
    : [payload.message ?? (payload.author ? payload : undefined)];
  for (const m of msgs) {
    if (!object(m)) continue;
    const role = m.author?.role;
    if (role === 'user') emit({...base,user:id(m.id),cid:base.cid || id(m.metadata?.conversation_id),
      inputRoute:model(m.metadata?.resolved_model_slug)});
    if (!publicReply(m)) continue;
    const hints = {...base, message:id(m.id), parent:id(m.parent_id)};
    emit(signal(m.metadata,'assistant',hints));
    nested(m.metadata?.turn_analytics,emit,hints);
    if(readTail && Array.isArray(m.content?.parts)) {
      const text=m.content.parts.at(-1);
      if(typeof text==='string') emit({...hints,tail:text.slice(-480),append:false});
    }
    if (object(m.metadata?.server_ste_metadata)) {
      const server = m.metadata.server_ste_metadata;
      emit(signal(server.metadata || server,'server',hints));
    }
  }
  if (base.cid || base.request || base.exchange || base.working) emit(base);
}

// Keep just the channel's role/identifiers and patch headers. In particular, an
// inherited content delta cannot become a model just because it resembles JSON.
export function decoder(emit, onIssue = () => {}, readTail = () => false) {
  const channels = new Map();
  let channel = 0, encoded = true;
  function issue() { channels.clear(); onIssue(); }
  function patch(op, state, prefix = '', depth = 0) {
    if (!object(op) || depth > 5) { issue(); return; }
    const relative = typeof op.p === 'string' ? op.p : (depth ? '' : state.path ?? '');
    if (relative.length > 170 || (relative && !relative.startsWith('/'))) return;
    const path = prefix + relative;
    const action = op.o ?? (depth ? 'add' : state.op ?? 'add');
    if (!depth) { state.path = path; state.op = action; }
    if (action === 'patch') {
      if (!Array.isArray(op.v) || op.v.length > 512) { issue(); return; }
      for (const child of op.v) patch(child,state,path,depth+1);
      return;
    }
    const v = op.v;
    if (!['append','replace','add','remove','truncate'].includes(action)) { issue(); return; }
    const relevant = /^\/(?:message(?:\/(?:author(?:\/role)?|metadata(?:\/(?:model_slug|resolved_model_slug))?))?|metadata(?:\/(?:model_slug|resolved_model_slug))?|resolved_model_slug)$/.test(path);
    if (action === 'remove' || action === 'truncate') {
      if (!path || relevant) issue();
      return;
    }
    if (path === '' || path === '/message') {
      if (!object(v)) return;
      const root = path ? {message:v} : v;
      if (action !== 'append' || root.message || root.type) {
        state.role = publicReply(root.message)
          ? 'assistant' : root.type === 'server_ste_metadata' ? 'server' : root.message?.author?.role==='user'?'user':'';
        state.cid = id(root.conversation_id);
        state.message = id(root.message?.id);
        state.parent = id(root.message?.parent_id || root.message?.metadata?.parent_id);
      }
      envelope(root,emit,'',readTail());
      return;
    }
    if (path === '/message/author' || path === '/message/author/role') {
      const role=path.endsWith('/role') ? v : v?.role;
      state.role=['assistant','user'].includes(role)?role:'';return;
    }
    if (path === '/message/id') { state.message = id(v); return; }
    if (path === '/message/parent_id') { state.parent = id(v); return; }
    if (path === '/conversation_id') { state.cid = id(v); return; }
    if (state.role==='assistant' && (
        (path==='/message/recipient' && v!=='all') || (path==='/message/channel' && v!=='final') ||
        (path==='/message/metadata/is_visually_hidden_from_conversation' && v===true) ||
        (path==='/message/metadata' && v?.is_visually_hidden_from_conversation===true))){
      state.role='';return;
    }
    if (state.role==='assistant' && readTail() && /^\/message\/content\/parts\/\d+$/.test(path) && typeof v==='string') {
      emit({cid:state.cid,message:state.message,parent:state.parent,tail:v.slice(-480),append:action==='append'});
      return;
    }
    if (path === '/resolved_model_slug' && ['assistant','server'].includes(state.role)) {
      emit({cid:state.cid, resolved:model(v), message:state.message}); return;
    }
    const prefixMeta=state.role==='assistant'?'/message/metadata':state.role==='server'?'/metadata':'';
    if (prefixMeta && path.startsWith(prefixMeta)) {
      const field=path.slice(prefixMeta.length);
      const hints={cid:state.cid,message:state.message,parent:state.parent};
      if (!field) nested(v?.turn_analytics,emit,hints);
      if(field==='/turn_analytics') {nested(v,emit,hints);return;}
      const child=field.match(/^\/turn_analytics\/server_ste_metadata(?:\/metadata)?(?:\/(resolved_model_slug|model_slug))?$/);
      if(child) {nested({server_ste_metadata:child[1]?{[child[1]]:v}:v},emit,hints);return;}
    }
    const m = path.match(/^\/(message\/)?metadata(?:\/([a-z_]+))?$/);
    if (!m || !state.role || (m[1] ? !['assistant','user'].includes(state.role) : state.role !== 'server')) return;
    if (m[2] && !allowed.has(m[2])) return;
    const meta = projectMeta(m[2] ? {[m[2]]:v} : v);
    emit(signal(meta,state.role,{cid:state.cid,message:state.message,parent:state.parent}));
  }
  function read(v, event = '') {
    if (Array.isArray(v)) {
      if(v.length>128)issue();
      for (const x of v.slice(0,128)) if(object(x))read(x,event);
      return;
    }
    if (!object(v)) return;
    if ('v' in v && (event === 'delta' || 'p' in v || 'o' in v || 'c' in v)) {
      if (!encoded) return;
      if (Number.isInteger(v.c) && v.c >= 0 && v.c < 65536) channel = v.c;
      else if (v.c !== undefined) { issue(); return; }
      if (!channels.has(channel)) {
        if (channels.size >= 64) channels.delete(channels.keys().next().value);
        channels.set(channel,{});
      }
      patch(v,channels.get(channel));
    } else envelope(v,emit,event,readTail());
  }
  function accept(text, event = '') {
    if (text.length > MAX_EVENT) { issue(); return; }
    if (text.trim() === '[DONE]') { channels.clear(); emit({done:true}); return; }
    if (!text.trim() || ['ping','keepalive'].includes(event)) return;
    let v;
    try { v = JSON.parse(text); } catch { issue(); return; }
    if (event === 'delta_encoding') {
      channels.clear(); channel = 0; encoded = v === 'v1';
      if (!encoded) issue();
      return;
    }
    read(v,event);
  }
  return {accept, read, issue};
}

export function socketItems(text) {
  if (typeof text !== 'string' || text.length > MAX_EVENT*2 || !text.includes('encoded_item')) return [];
  let raw;
  try { raw = JSON.parse(text); } catch { return []; }
  const list = Array.isArray(raw) ? raw.slice(0,80) : [raw];
  const out = [];
  for (const env of list) {
    const outer = env?.payload, inner = outer?.payload;
    let encoded = inner?.encoded_item ?? outer?.encoded_item ?? env?.encoded_item;
    if (object(encoded)) encoded=JSON.stringify(encoded);
    const topic = id(env?.topic_id || outer?.topic_id || inner?.topic_id);
    if (typeof encoded === 'string' && encoded.length <= MAX_EVENT)
      out.push({topic,text:encoded,cid:id(env?.conversation_id || outer?.conversation_id || inner?.conversation_id),
        exchange:id(env?.turn_exchange_id || outer?.turn_exchange_id || inner?.turn_exchange_id),
        working:id(env?.working_turn_id || outer?.working_turn_id || inner?.working_turn_id)});
  }
  return out;
}
