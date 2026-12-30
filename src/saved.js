import {clean,id,model,LIMIT,effort} from './model.js';
import {askedForModel,declarationAtEnd,instruction} from './declaration.js';
import {turnSummary} from './stream.js';

// Only consume conversation details the page loads itself. No list or search results.
export function detailId(input, init, origin) {
  try {
    const req=input instanceof Request;
    if ((init?.method ?? (req ? input.method : 'GET')).toUpperCase()!=='GET') return '';
    const url=new URL(req?input.url:input,origin);
    if (url.origin!==origin) return '';
    return id(url.pathname.match(/^\/backend-(?:api|anon)\/(?:f\/)?conversation\/([a-z0-9_-]+)\/?$/i)?.[1]);
  } catch { return ''; }
}

// Follow the actual parent, skipping only tool and hidden assistant steps.
// Never use another branch, an earlier public answer or "the last question on the page".
function savedDeclaration(mapping,node) {
  const answer=node.message;
  let parent=id(node.parent);
  if (!parent || (answer.parent_id && parent!==id(answer.parent_id)))return {};
  const walked=new Set();
  while(parent && walked.size<16 && !walked.has(parent) && Object.hasOwn(mapping,parent)){
    walked.add(parent);
    const p=mapping[parent],m=p?.message;
    if(!m || (p.id && id(p.id)!==parent))return {};
    if(m.author?.role==='user'){
      const input=m.content?.parts;
      if(m.metadata?.is_visually_hidden_from_conversation || !Array.isArray(input) || !askedForModel(input))return {};
      const prompt=input.at(-1);
      const ask=typeof prompt==='string' && Object.values(instruction).some(line=>prompt.endsWith('\n\n'+line))?'auto':'manual';
      const content=answer.content?.parts;
      const reported=declarationAtEnd(Array.isArray(content)?content.at(-1):null,ask);
      return reported?{ask,reported}:{};
    }
    if(m.author?.role!=='tool' && !(m.author?.role==='assistant' &&
      (m.metadata?.is_visually_hidden_from_conversation || (m.recipient && m.recipient!=='all') ||
       (m.channel && m.channel!=='final'))))return {};
    parent=id(p.parent);
  }
  return {};
}

// A tree can include deleted or regenerated alternatives. Walk only the displayed ancestry.
export function savedReplies(payload,cid) {
  const mapping=payload?.mapping;
  let cursor=id(payload?.current_node);
  const declared=id(payload?.conversation_id)||id(payload?.id);
  if (!id(cid) || (declared && declared!==cid) || !mapping || Array.isArray(mapping) || typeof mapping!=='object') return [];
  const seen=new Set(), replies=[];
  while (cursor && seen.size<512 && replies.length<LIMIT && !seen.has(cursor) && Object.hasOwn(mapping,cursor)) {
    seen.add(cursor);
    const node=mapping[cursor], m=node?.message, meta=m?.metadata||{}, message=id(m?.id);
    const current=cursor;cursor=id(node?.parent);
    if (!message || (id(node?.id) && id(node.id)!==current) || m.author?.role!=='assistant' ||
        (m.recipient && m.recipient!=='all') || (m.channel && m.channel!=='final') ||
        meta.is_visually_hidden_from_conversation===true ||
        (m.status && !['finished_successfully','completed'].includes(m.status)) ||
        (m.content?.content_type && !['text','multimodal_text'].includes(m.content.content_type))) continue;
    const label=model(meta.model_slug),route=model(meta.resolved_model_slug);
    const extra=turnSummary(meta.turn_analytics,{cid,message,request:id(meta.request_id)}) || {};
    const declaration=savedDeclaration(mapping,node);
    if (!label && !route && !extra.turnResolved && !extra.turnServer && !declaration.reported) continue;
    const at=Number.isFinite(m.create_time) ? Math.round(m.create_time*(m.create_time<1e11?1000:1)) : Date.now();
    const record=clean({key:crypto.randomUUID(),mode:'saved',phase:'complete',at,label,...declaration,
      turnResolved:[extra.turnResolved],turnServer:[extra.turnServer],runtime:extra.runtime,
      resolved:[route],savedDefault:model(meta.default_model_slug),serverRequest:model(meta.requested_model_slug),
      automatic:meta.did_auto_switch_to_reasoning===true || extra.automatic,effort:effort(meta.thinking_effort || meta.reasoning_effort)});
    replies.push({record,cid,message});
  }
  return replies;
}
