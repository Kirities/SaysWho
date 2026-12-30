// Public, transport-independent data contract. No path accepts arbitrary page strings.
export const phases = ['running','handoff','complete','partial','timeout','failed','cancelled','label'];
export const modes = ['sse','json','ws','page','http','saved'];
export const knownEfforts = ['none','instant','minimal','light','low','standard','medium','high','xhigh','extra_high','max','pro','ultra','extended','heavy','thinking','auto'];
export const LIMIT = 36;
const autoNames = ['auto','default','router','chatgpt','dynamic','auto-thinking','automatic'];
export const unique = (array) => [...new Set(array.filter(Boolean))];
export const id = v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(v) ? v : '';
export const model = v => typeof v === 'string' && v.length <= 72 &&
  /^(?:(?:chatgpt|gpt|o[1-9]\d*|codex)(?:[._-][a-z0-9]+){0,12}|auto(?:-thinking)?|default|router|dynamic|automatic)$/i.test(v) ? v : '';
export const effort = v => typeof v === 'string' && knownEfforts.includes(v.toLowerCase()) ? v.toLowerCase() : '';
const names = values => Array.isArray(values) ? unique(values.slice(0,5).map(model)) : [];
export function clean(input) {
  if (!input || !id(input.key) || !phases.includes(input.phase) || !modes.includes(input.mode)) return null;
  return {
    key: id(input.key), phase: input.phase, mode: input.mode, requested: model(input.requested),
    resolved: names(input.resolved), server: names(input.server), header: names(input.header), label: model(input.label),
    turnResolved:names(input.turnResolved),turnServer:names(input.turnServer),
    completed:names(input.completed), created:model(input.created),pageLabel:model(input.pageLabel),
    savedDefault:model(input.savedDefault), serverRequest:model(input.serverRequest),
    inputRoutes:names(input.inputRoutes), recovered:model(input.recovered),
    ask:['auto','manual','skipped'].includes(input.ask)?input.ask:'',
    reported:['auto','manual'].includes(input.ask) && input.phase==='complete'?model(input.reported):'',
    runtime:['Harmony','Codex','cca'].includes(input.runtime) ? input.runtime:'',
    task: input.task === true, effort: effort(input.effort), automatic: input.automatic === true, incomplete: input.incomplete === true,
    at: Number.isSafeInteger(input.at) && input.at > 0 && input.at <= Date.now() + 10000 ? input.at : Date.now()
  };
}

// Normalization is purposely limited. The raw identifiers remain visible in the details.
export function canonical(s) {
  return (s || '').toLowerCase().replace(/^gpt-(\d+)-([0-9])(?=-|$)/, 'gpt-$1.$2');
}
export const base = s => canonical(s).replace(/-\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, '').replace(/-wm$/, '');
export const automatic = s => autoNames.includes(canonical(s)) || /(?:^|-)auto(?:-|$)/.test(canonical(s));
export function display(s) {
  if (!s) return '—';
  const pretty = canonical(s).replace(/-wm$/,'').replace(/^gpt-(?=\d)/,'GPT‑').replace(/^chatgpt(?=-|$)/,'ChatGPT')
    .replace(/-/g, ' ').replace(/\b(astra|sol|luna|terra|pro|thinking|instant|auto|default|codex|chat|turbo|mini)\b/g,
      word => word === 'mini' ? word : word[0].toUpperCase() + word.slice(1));
  return pretty + (/-wm$/i.test(s) ? ' · Work' : '');
}
export function result(r) {
  if (!r) return {code:'waiting', tone:'idle', source:'none', value:'', alert:false};
  const resolved=unique([...r.resolved,...(r.turnResolved||[])]);
  const server=unique([...r.server,...(r.turnServer||[])]);
  const explicit = unique(resolved.map(canonical));
  const completed = unique((r.completed || []).map(canonical));
  const other = unique(server.map(canonical));
  const hdr = unique((r.header || []).map(canonical));
  const [source,value] = [
    ['resolved',resolved[0]],['completed',r.completed?.[0]],['recovered',r.recovered],
    ['inputRoute',r.inputRoutes?.[0]],['server',server[0]],
    ['header',r.header?.[0]],['label',r.label || r.pageLabel],['created',r.created]
  ].find(([,id])=>id) || ['none',''];
  const finished = r.phase === 'complete';
  const state = (code, tone = 'idle', alert = false) => ({code, tone, source, value, alert});
  if (['failed','cancelled','timeout','partial'].includes(r.phase)) return state(r.phase);
  if (r.task) return state('task','live');
  if (explicit.length > 1 || completed.length > 1 ||
    (explicit.length && completed.length && base(explicit[0])!==base(completed[0])) ||
    (!explicit.length && !completed.length && (other.length > 1 || hdr.length > 1))) return state('conflict', 'caution');
  if (!finished && r.phase !== 'label') {
    const provisional = !r.incomplete && r.requested && explicit.length === 1 &&
      !r.automatic && !automatic(value) && !automatic(r.requested) && base(value) !== base(r.requested);
    return provisional ? state('liveDiff','caution') : state(r.phase,'live');
  }
  if (r.incomplete) return state('partial');
  if (r.mode==='saved') {
    const ref=r.serverRequest || r.savedDefault || r.label;
    if(source==='none' && r.reported)return {...state('savedClaim'),source:'reported',value:r.reported};
    if (explicit.length && ref && !automatic(ref) && !automatic(value) && !r.automatic && base(ref)!==base(value))
      return state('savedDiff','caution');
    return state(explicit.length ? 'savedRoute' : 'savedLabel');
  }
  if (source==='none' && r.runtime && !r.reported) return {...state('runtimeOnly'),source:'runtime',value:r.runtime};
  if (!r.requested) return state(r.phase === 'label' ? 'label' : 'noRequest');
  if (automatic(r.requested) || automatic(value) || r.automatic) return state('auto','live');
  if (source==='recovered') return base(value)===base(r.requested) ? state('recoveredSame','good') : state('recoveredDiff','caution');
  const answer=r.label || r.pageLabel;
  if (!explicit.length && !completed.length && hdr.length && other.length && base(hdr[0])!==base(other[0]))
    return state('conflict','caution');
  if (!explicit.length && !completed.length && answer && !automatic(answer) &&
      base(answer)!==base(r.requested) && base(value)===base(r.requested) &&
      !['created','inputRoute'].includes(source))
    return {...state('labelDiff','caution'),source:'label',value:answer};
  if (source==='inputRoute') {
    if (unique(r.inputRoutes.map(canonical)).length>1 || other.some(v=>base(v)!==base(r.requested)&&base(v)!==base(value)))
      return state('conflict','caution');
    return base(value)===base(r.requested)?state('inputSame'):state('inputDiff','caution');
  }
  if (r.reported && !['resolved','completed'].includes(source) &&
      (!value || base(value)===base(r.requested))) {
    const diff=base(r.reported)!==base(r.requested);
    return {...state(diff?'selfDiff':'selfOnly',diff?'caution':'idle'),source:'reported',value:r.reported};
  }
  if (source==='label' && base(value)!==base(r.requested)) return state('labelDiff','caution');
  if (source==='created') return state('createdOnly');
  if (source==='label' || source==='none') return state('unknown');
  if (source === 'header') return base(value) === base(r.requested) ? state('headerOnly') : state('headerDiff','caution');
  if (canonical(r.requested) === canonical(value)) {
    if (source === 'server') return state('unconfirmed');
    if ([...other,...hdr,answer].some(v => v && !automatic(v) && base(v) !== base(value))) return state('mixed','caution');
    return state('same','good');
  }
  if (base(r.requested) === base(value)) return state('variant');
  if (source === 'server') return state('serverDiff','caution');
  // A label-only mismatch never reaches this branch. A conflict between two explicit
  // values has already been excluded. A weaker STE echo cannot veto an explicit field.
  return state('different','warn',true);
}

// Count comparable observations, not a prediction of identity or quality.
export function overview(rows) {
  let total=0,routed=0,changed=0,paired=0,agree=0;
  for (const row of rows) {
    if(row.phase!=='complete' || row.task)continue;
    total++;
    const r=result(row);
    if(row.incomplete || r.code==='conflict' || !['resolved','completed','recovered'].includes(r.source))continue;
    routed++;
    if(r.alert || r.code==='recoveredDiff')changed++;
    if(row.reported && !automatic(r.value)) {
      paired++;
      if(base(row.reported)===base(r.value))agree++;
    }
  }
  return {total,routed,changed,paired,agree};
}
export function receipt(row) {
  const r = clean(row);
  if (!r) return null;
  const {key, ...fields} = r;
  return {schema:'sayswho/1', time:new Date(fields.at).toISOString(), result:result(r).code,
    source:fields.mode, state:fields.phase, model:fields.requested || null,
    thinking_effort:fields.effort || null, resolved_model_slug:fields.resolved,
    turn_resolved_model_slug:fields.turnResolved,turn_server_model_slug:fields.turnServer,
    server_ste_model_slug:fields.server, model_headers:fields.header, assistant_model_slug:fields.label || null,
    response_completed_model:fields.completed, response_created_model:fields.created || null,
    page_model_slug:fields.pageLabel||null,
    default_model_slug:fields.savedDefault || null, requested_model_slug:fields.serverRequest || null,
    user_resolved_model_slug:fields.inputRoutes, saved_resolved_model_slug:fields.recovered||null, runtime:fields.runtime||null,
    self_report:fields.reported||null, model_question:fields.ask||null,
    multi_stage_hint:fields.task, automatic_hint:fields.automatic, incomplete:fields.incomplete};
}
