import {clean,id,model,LIMIT} from './model.js';
import {chatFromPath} from './watch.js';

// A page-scoped ledger. SaysWho never persists message or conversation identifiers.
export class Ledger {
  constructor(path) {
    this.entries = []; this.ignored = new Set(); this.home = 0;
    this.path = ''; this.switch(path); this.fallback = null;
  }
  switch(path) {
    const cid = chatFromPath(path);
    if (this.path === path) return false;
    const last = this.group;
    this.path = path;
    if (!cid && last?.startsWith('@') && !this.entries.some(e => e.group === last)) return false;
    const group = cid || '@'+(++this.home);
    if (last === group) return false;
    // An empty new-chat URL becomes /c/<id> as soon as the first request resolves.
    // Only promote an unattached, in-flight row. A known response ID always wins.
    if (cid && last?.startsWith('@')) {
      const pending = this.entries.filter(e => e.group === last && ['running','handoff'].includes(e.row.phase));
      if (pending.length === 1) pending[0].group = cid;
    }
    this.group = group;
    this.fallback = null;
    return true;
  }
  update(packet) {
    const row = clean(packet?.record);
    if (!row || this.ignored.has(row.key)) return null;
    let entry = this.entries.find(e => e.row.key === row.key);
    const cid = id(packet.cid), msg = id(packet.message);
    if (!entry) {
      entry = {row, group:cid || this.group,origin:this.group};
      this.entries.unshift(entry);
    } else {
      if (!['running','handoff'].includes(entry.row.phase)) return null;
      row.at = entry.row.at;
      entry.row = row;
      if (cid) entry.group = cid;
    }
    if (msg) entry.message = msg;
    this.entries = this.entries.slice(0,LIMIT);
    return this.belongs(entry) ? entry : null;
  }
  belongs(e) { return e.group === this.group || (this.group.startsWith('@') && e.origin === this.group); }
  rows() { return this.entries.filter(e => this.belongs(e)).map(e => e.row); }
  current() { return this.rows()[0] || this.fallback; }
  pageLabel(label) {
    const m = model(label);
    if ((this.fallback?.label || '') === m) return false;
    this.fallback = m ? clean({key:'page-label',phase:'label',mode:'page',label:m,at:Date.now()}) : null;
    return !this.rows().length;
  }
  clear() {
    for (const e of this.entries) if (this.belongs(e)) this.ignored.add(e.row.key);
    if (this.ignored.size > LIMIT*3) this.ignored = new Set([...this.ignored].slice(-LIMIT*2));
    this.entries = this.entries.filter(e => !this.belongs(e));
  }
}
