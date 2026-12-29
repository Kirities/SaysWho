// Public, transport-independent data contract. No path accepts arbitrary page strings.
export const phases = ['running','handoff','complete','partial','timeout','failed','cancelled','label'];
export const modes = ['sse','json','ws','page','http'];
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
    task: input.task === true, effort: effort(input.effort), automatic: input.automatic === true, incomplete: input.incomplete === true,
    at: Number.isSafeInteger(input.at) && input.at > 0 && input.at <= Date.now() + 10000 ? input.at : Date.now()
  };
}

// Normalization is purposely limited. The raw identifiers remain visible in the details.
export function canonical(s) {
  return (s || '').toLowerCase().replace(/^gpt-(\d+)-([0-9])(?=-|$)/, 'gpt-$1.$2');
}
export const base = s => canonical(s).replace(/-wm$/, '');
export const automatic = s => autoNames.includes(canonical(s)) || /(?:^|-)auto(?:-|$)/.test(canonical(s));
export function display(s) {
  if (!s) return '—';
  const pretty = base(s).replace(/^gpt-(?=\d)/,'GPT‑').replace(/^chatgpt(?=-|$)/,'ChatGPT')
    .replace(/-/g, ' ').replace(/\b(astra|sol|luna|terra|pro|thinking|instant|auto|default|codex|chat|turbo|mini)\b/g,
      word => word === 'mini' ? word : word[0].toUpperCase() + word.slice(1));
  return pretty + (/-wm$/i.test(s) ? ' · Work' : '');
}
export function result(r) {
  if (!r) return {code:'waiting', tone:'idle', source:'none', value:'', alert:false};
  const explicit = unique(r.resolved.map(canonical));
  const other = unique(r.server.map(canonical));
  const hdr = unique((r.header || []).map(canonical));
  const source = explicit.length ? 'resolved' : other.length ? 'server' : hdr.length ? 'header' : r.label ? 'label' : 'none';
  const value = (source === 'resolved' ? r.resolved[0] : source === 'server' ? r.server[0] : source === 'header' ? r.header[0] : r.label) || '';
  const finished = r.phase === 'complete';
  const state = (code, tone = 'idle', alert = false) => ({code, tone, source, value, alert});
  if (['failed','cancelled','timeout','partial'].includes(r.phase)) return state(r.phase);
  if (r.task) return state('task','live');
  if (explicit.length > 1 || (!explicit.length && (other.length > 1 || hdr.length > 1))) return state('conflict', 'caution');
  if (!finished && r.phase !== 'label') {
    const provisional = !r.incomplete && r.requested && explicit.length === 1 &&
      !r.automatic && !automatic(value) && !automatic(r.requested) && base(value) !== base(r.requested);
    return provisional ? state('liveDiff','caution') : state(r.phase,'live');
  }
  if (r.incomplete) return state('partial');
  if (!r.requested) return state(r.phase === 'label' ? 'label' : 'noRequest');
  if (!explicit.length && !other.length && !hdr.length) return state('unknown');
  if (automatic(r.requested) || automatic(value) || r.automatic) return state('auto','live');
  if (!explicit.length && hdr.length && other.length && base(hdr[0]) !== base(other[0])) return state('conflict','caution');
  if (source === 'header') return base(value) === base(r.requested) ? state('headerOnly') : state('headerDiff','caution');
  if (canonical(r.requested) === canonical(value)) {
    if (source === 'server') return state('unconfirmed');
    if ([...other,...hdr].some(otherName => base(otherName) !== base(value))) return state('mixed','caution');
    return state('same','good');
  }
  if (base(r.requested) === base(value)) return state('variant');
  if (source === 'server') return state('serverDiff','caution');
  // A label-only mismatch never reaches this branch. A conflict between two explicit
  // values has already been excluded. A weaker STE echo cannot veto an explicit field.
  return state('different','warn',true);
}

export function receipt(row) {
  const r = clean(row);
  if (!r) return null;
  const {key, ...fields} = r;
  return {schema:'sayswho/1', time:new Date(fields.at).toISOString(), result:result(r).code,
    source:fields.mode, state:fields.phase, model:fields.requested || null,
    thinking_effort:fields.effort || null, resolved_model_slug:fields.resolved,
    server_ste_model_slug:fields.server, model_headers:fields.header, assistant_model_slug:fields.label || null,
    multi_stage_hint:fields.task, automatic_hint:fields.automatic, incomplete:fields.incomplete};
}
