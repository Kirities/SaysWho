import {eventKey,askKey} from './watch.js';
import {client} from './client.js';
const instance=client({
  lab:()=>chrome.runtime.sendMessage({type:'lab'}).catch(()=>{}),
  storage:{
    read:()=>chrome.storage.local.get(null),
    write:patch=>{try{chrome.storage.local.set(patch).catch(()=>{});}catch{}},
    subscribe:fn=>chrome.storage.onChanged.addListener((changes,area)=>{
      if(area==='local')fn(Object.fromEntries(Object.entries(changes).map(([k,v])=>[k,v.newValue])));
    })
  },
  send:msg=>{try{chrome.runtime.sendMessage(msg).catch(()=>{});}catch{}},
  listen:fn=>chrome.runtime.onMessage.addListener((request,sender,reply)=>{
    if(sender.id===chrome.runtime.id && !sender.tab)reply(fn(request));
  })
});
window.addEventListener(askKey,e=>{
  e.stopImmediatePropagation();
  if(chrome.runtime?.id && instance.api.prefs().ask)e.preventDefault();
},{capture:true});
document.addEventListener(eventKey,e=>{
  if(typeof e.detail!=='string'||e.detail.length>4096)return;
  try { instance.receive(JSON.parse(e.detail)); } catch {}
});
