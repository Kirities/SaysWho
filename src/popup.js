import {panel,preferences,elementFactory} from './ui.js';
import {clean} from './model.js';
const {el,button,ico}=elementFactory(document);
const slot=document.querySelector('#app');
const sRoot=slot.attachShadow({mode:'open'});
let active, found=false, ctl, data=null, settings=preferences();
async function tab(request) {
  try { if (active?.id!=null) return await chrome.tabs.sendMessage(active.id,request,{frameId:0}); }
  catch {}
}
async function pull() {
  const packet=await tab({type:'get'});
  const next=clean(packet?.row);
  const change=JSON.stringify(data)!==JSON.stringify(next) || found!==!!packet;
  data=next;found=!!packet;
  if (change) ctl?.render();
}
async function patch(update) {
  settings=preferences({...settings,...update});ctl?.render();
  await chrome.storage.local.set(update);
}
async function launch(history) {
  await tab({type:'report',history});window.close();
}
function popupBody({toggle,t,message}) {
  const openLab=()=>{ chrome.tabs.create({url:chrome.runtime.getURL('lab.html')});window.close(); };
  const lab=button('text-link',t('lab'),openLab,ico('live',15),t('lab'));
  if(!found) {
    return el('div','onboard',el('h2','',t('website')),el('p','small',t('webInfo')),
      button('primary full',t('open'),()=>{chrome.tabs.create({url:'https://chatgpt.com/'});window.close();},t('open'),ico('arrow',16)),lab);
  }
  const notify=async()=>{
    if(settings.notify) {await patch({notify:false});await chrome.permissions.remove({permissions:['notifications']});return;}
    try {
      if(await chrome.permissions.request({permissions:['notifications']})) {await patch({notify:true,quiet:false});return;}
    } catch {}
    message(t('blocked'));
  };
  return el('div','popup-settings',
    toggle('show','showBar'),toggle('ask','ask',null,'askInfo'),toggle('notify','notify',notify,'notifyNote'),
    el('div','popup-links',button('text-link',t('recent'),()=>launch(true),ico('clock',14),t('recent')),lab,
    button('text-link',t('details'),()=>launch(false),t('details'),ico('arrow',14))));
}
async function start(){
  [active]=await chrome.tabs.query({active:true,currentWindow:true});
  settings=preferences(await chrome.storage.local.get(null));
  if (settings.notify && !await chrome.permissions.contains({permissions:['notifications']}))await patch({notify:false});
  await pull();
  ctl=panel(sRoot,{current:()=>data,rows:()=>data?[data]:[],prefs:()=>settings,set:patch,popupBody,available:()=>found},'popup');
  setInterval(pull,1000);
}
start();
