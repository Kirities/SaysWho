import {clean,id,model,LIMIT,effort} from './model.js';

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

// A tree can include deleted or regenerated alternatives. Walk only the displayed ancestry.
export function savedReplies(payload,cid) {
  const mapping=payload?.mapping;
  let cursor=id(payload?.current_node);
  const declared=id(payload?.conversation_id)||id(payload?.id);
  if (!id(cid) || (declared && declared!==cid) || !mapping || Array.isArray(mapping) || typeof mapping!=='object') return [];
  const seen=new Set(), replies=[];
  while (cursor && seen.size<512 && replies.length<LIMIT && !seen.has(cursor) && Object.hasOwn(mapping,cursor)) {
    seen.add(cursor);
    const node=mapping[cursor], m=node?.message, meta=m?.metadata, message=id(m?.id);
    const current=cursor;cursor=id(node?.parent);
    if (!message || (id(node?.id) && id(node.id)!==current) || m.author?.role!=='assistant' ||
        (m.recipient && m.recipient!=='all') || (m.channel && m.channel!=='final') ||
        !meta || meta.is_visually_hidden_from_conversation===true ||
        (m.status && !['finished_successfully','completed'].includes(m.status)) ||
        (m.content?.content_type && !['text','multimodal_text'].includes(m.content.content_type))) continue;
    const label=model(meta.model_slug),route=model(meta.resolved_model_slug);
    if (!label && !route) continue;
    const at=Number.isFinite(m.create_time) ? Math.round(m.create_time*(m.create_time<1e11?1000:1)) : Date.now();
    const record=clean({key:crypto.randomUUID(),mode:'saved',phase:'complete',at,label,
      resolved:[route],savedDefault:model(meta.default_model_slug),serverRequest:model(meta.requested_model_slug),
      automatic:meta.did_auto_switch_to_reasoning===true,effort:effort(meta.thinking_effort || meta.reasoning_effort)});
    replies.push({record,cid,message});
  }
  return replies;
}
