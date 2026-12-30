import {clean,id,model,LIMIT,unique,canonical} from './model.js';
import {chatFromPath} from './watch.js';

// A page-scoped ledger. SaysWho never persists message or conversation identifiers.
export class Ledger {
  constructor(path) {
    this.entries = []; this.ignored = new Set(); this.hiddenSaved = new Set(); this.home = 0;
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
    if(row.mode==='saved'){
      if (!cid || !msg || row.phase!=='complete' || this.hiddenSaved.has(cid)) return null;
      const existing=this.entries.find(e=>e.group===cid && e.message===msg);
      if (existing) {
        const previous=existing.row;
        if(previous.phase!=='complete')return null;
        let changed=false;
        const routes=[...row.resolved,...row.turnResolved];
        if (unique(routes.map(canonical)).length===1 && !previous.resolved.length && !previous.turnResolved.length &&
            !previous.completed.length && !previous.recovered) {
          if (previous.mode==='saved') {
            previous.resolved=row.resolved;
            previous.turnResolved=row.turnResolved;
          } else previous.recovered=routes[0];
          previous.automatic ||= row.automatic;
          changed=true;
        }
        if(row.reported && !previous.reported && (previous.mode==='saved' || ['manual','auto'].includes(previous.ask))) {
          previous.reported=row.reported;previous.ask ||= row.ask;changed=true;
        }
        return changed && this.belongs(existing)?existing:null;
      }
      entry={row,group:cid,origin:cid,message:msg};
      this.entries.push(entry);
      this.entries.sort((a,b)=>Number(a.row.mode==='saved')-Number(b.row.mode==='saved') || b.row.at-a.row.at);
      this.entries.length=Math.min(LIMIT,this.entries.length);
      return this.belongs(entry)&&this.entries.includes(entry)?entry:null;
    }
    if (!entry) {
      entry = {row, group:cid || this.group,origin:this.group};
      this.entries.unshift(entry);
    } else {
      if (!['running','handoff'].includes(entry.row.phase)) return null;
      row.at = entry.row.at;
      entry.row = row;
      if (cid) entry.group = cid;
    }
    if (msg) {
      entry.message = msg;
      this.entries=this.entries.filter(e=>e.row.mode!=='saved'||e.group!==entry.group||e.message!==msg);
    }
    this.entries = this.entries.slice(0,LIMIT);
    return this.belongs(entry) ? entry : null;
  }
  belongs(e) { return e.group === this.group || (this.group.startsWith('@') && e.origin === this.group); }
  rows() { return this.entries.filter(e => this.belongs(e)).map(e => e.row); }
  current() { return this.rows()[0] || this.fallback; }
  // A late page render may fill a gap only for this exact active reply.
  supplement(entry, reported, label) {
    if (!this.entries.includes(entry) || !this.belongs(entry) || !entry.message ||
        entry.row.phase!=='complete' || entry.row.mode==='saved') return false;
    const row=entry.row;
    let changed=false;
    if (!row.reported && ['auto','manual'].includes(row.ask) && model(reported)) {
      row.reported=reported;changed=true;
    }
    if (!row.label && !row.pageLabel && model(label)) {row.pageLabel=label;changed=true;}
    return changed;
  }
  pageLabel(label) {
    const m = model(label);
    if ((this.fallback?.label || '') === m) return false;
    this.fallback = m ? clean({key:'page-label',phase:'label',mode:'page',label:m,at:Date.now()}) : null;
    return !this.rows().length;
  }
  clear() {
    if(!this.group.startsWith('@'))this.hiddenSaved.add(this.group);
    if(this.hiddenSaved.size>LIMIT)this.hiddenSaved.delete(this.hiddenSaved.values().next().value);
    for (const e of this.entries) if (this.belongs(e)) this.ignored.add(e.row.key);
    if (this.ignored.size > LIMIT*3) this.ignored = new Set([...this.ignored].slice(-LIMIT*2));
    this.entries = this.entries.filter(e => !this.belongs(e));
  }
}
