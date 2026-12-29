import {panel,preferences} from './ui.js';
import {Ledger} from './ledger.js';
import {result} from './model.js';

export function client({storage,send,listen,demo=false,root=null}) {
  const ledger=new Ledger(location.pathname);
  let settings=preferences(),ui,pipUI,pipWin,scheduled=false,lastBadge='',ready=false;
  let themeWatcher;
  const api={
    demo, rows:()=>ledger.rows(),current:()=>ledger.current(),prefs:()=>settings,
    set(patch) {
      settings=preferences({...settings,...patch});
      storage?.write(patch); refresh();
    },
    clear(){ledger.clear();refresh();},
    theme() {
      const node=document.documentElement;
      if (node?.classList.contains('dark') || node?.style.colorScheme==='dark') return 'dark';
      if (node?.classList.contains('light') || node?.style.colorScheme==='light') return 'light';
    }
  };
  if ('documentPictureInPicture' in window && !demo) api.pip=async()=>{
    if (pipWin && !pipWin.closed) {pipWin.focus(); return;}
    const w=await window.documentPictureInPicture.requestWindow({width:364,height:390,preferInitialWindowPlacement:true});
    pipWin=w;
    w.document.title='SaysWho'; w.document.body.style.margin='0';
    const slot=w.document.createElement('div');
    w.document.body.append(slot);
    pipUI=panel(slot.attachShadow({mode:'open'}),{...api,pip:null},'float');
    w.addEventListener('pagehide',()=>{pipWin=pipUI=null;},{once:true});
  };
  function refresh() {
    if(scheduled)return; scheduled=true;
    queueMicrotask(()=>{
      scheduled=false;ui?.render();pipUI?.render();
      const row=api.current(), badge=result(row).alert?'!':'';
      if (send && (badge!==lastBadge || !ready)) { send({type:'badge',badge});lastBadge=badge;ready=true; }
    });
  }
  function sync() {
    if(ledger.switch(location.pathname)) {
      ui?.minimize(false);pipUI?.go(); refresh();
    }
  }
  function receive(packet) {
    if (!packet?.record) return;
    sync();
    const state=ledger.update(packet);
    if(!state)return;
    if(result(state.row).alert) {
      if(api.current()?.key===state.row.key)ui?.notify(state.row.key);
      if(settings.notify&&!settings.quiet) send?.({type:'notify',row:state.row,lang:settings.lang});
    }
    refresh();
  }
  function pageLabel() {
    sync();
    if(ledger.rows().length)return;
    const tags=document.querySelectorAll('[data-message-author-role="assistant"][data-message-model-slug]');
    const node=tags[tags.length-1];
    if(ledger.pageLabel(node?.getAttribute('data-message-model-slug')))refresh();
  }
  function init() {
    const host=root||document.createElement('div');
    if (!root) {
      host.id='sayswho-route-indicator';document.documentElement.append(host);
    }
    ui=panel(host.attachShadow({mode:'open'}),api);
    if(!demo) {
      pageLabel();
      const timer=setInterval(()=>{if (!host.isConnected) {clearInterval(timer);themeWatcher.disconnect();return;} pageLabel();},1150);
      themeWatcher=new MutationObserver(refresh);
      themeWatcher.observe(document.documentElement,{attributes:true,attributeFilter:['class','style']});
      window.addEventListener('popstate',sync);
      window.navigation?.addEventListener('navigatesuccess',sync);
    }
    refresh();
  }
  if(storage) {
    storage.read().then(x=>{settings=preferences(x); refresh();}).catch(()=>{});
    storage.subscribe?.(patch=>{settings=preferences({...settings,...patch});refresh();});
  }
  listen?.(message=>{
    sync();
    if(message?.type==='get') return {row:api.current(),n:api.rows().length};
    if(message?.type==='report') {
      if(!settings.show)api.set({show:true}); ui?.go(message.history?'history':'home');return {ok:true};
    }
    if(message?.type==='sync')refresh();
  });
  if(document.body)init();
  else document.addEventListener('DOMContentLoaded',init,{once:true});
  return {api,receive,show:(view)=>ui.go(view),hide:()=>ui.minimize(),ledger};
}
