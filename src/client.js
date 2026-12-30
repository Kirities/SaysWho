import {panel,preferences} from './ui.js';
import {Ledger} from './ledger.js';
import {result} from './model.js';
import {declarationAtEnd} from './declaration.js';

// Walk backward through the last visible paragraph. Avoid serializing long answers,
// code blocks, quoted passages and action buttons into a single text string.
function replyEnd(node) {
  const bodies=node.querySelectorAll('.markdown');
  const body=bodies[bodies.length-1];
  if (!body) return '';
  const block=body.lastElementChild || body;
  if (block!==body && !block.matches('p,div'))return '';
  if (block.closest('pre,blockquote,button,[hidden],[aria-hidden="true"]'))return '';
  const walker=document.createTreeWalker(block,NodeFilter.SHOW_ALL);
  let leaf=block;
  while (leaf.lastChild)leaf=leaf.lastChild;
  walker.currentNode=leaf;
  let tail='';
  for(let i=0;leaf && i<60 && tail.length<480;i++,leaf=walker.previousNode()){
    if (leaf.nodeType===Node.TEXT_NODE) {
      if(leaf.parentElement?.closest('pre,blockquote,button,[hidden],[aria-hidden="true"]'))return '';
      tail=leaf.data.slice(-(480-tail.length))+tail;
      if(tail.includes('\n'))break;
    } else if (leaf.nodeName==='BR') break;
  }
  return tail;
}

export function client({storage,send,listen,lab,demo=false,root=null}) {
  const ledger=new Ledger(location.pathname);
  let settings=preferences(),ui,pipUI,pipWin,scheduled=false,lastBadge='',ready=false;
  let themeWatcher,theme;
  const pending=new Map();
  const api={
    demo,lab,rows:()=>ledger.rows(),current:()=>ledger.current(),prefs:()=>settings,
    set(patch) {
      settings=preferences({...settings,...patch});
      storage?.write(patch); refresh();
    },
    clear(){ledger.clear();stopPending();refresh();},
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
      stopPending();
      ui?.minimize(false);pipUI?.go(); refresh();
    }
  }
  function stopPending() {
    for (const timer of pending.values())clearTimeout(timer);
    pending.clear();
  }
  function checkRendered(entry) {
    const {row,message}=entry;
    if (!message || row.phase!=='complete' || row.mode==='saved' || demo) return;
    const needsReport=()=>['auto','manual'].includes(row.ask) && !row.reported;
    const needsLabel=()=>!row.label && !row.pageLabel && !row.resolved.length && !row.turnResolved.length && !row.completed.length;
    if (!needsReport() && !needsLabel())return;
    const delays=[100,350,900,1900];
    let tries=0;
    function sample() {
      pending.delete(row.key);
      sync();
      if (!ledger.belongs(entry) || !ledger.entries.includes(entry))return;
      // Message IDs have already passed id()'s restricted character check.
      const matches=document.querySelectorAll('[data-message-author-role="assistant"][data-message-id="'+message+'"]');
      const node=matches.length===1 && matches[0];
      if(node && !node.closest('[hidden],[aria-hidden="true"]')) {
        const reported=needsReport()?declarationAtEnd(replyEnd(node),row.ask):'';
        const label=needsLabel()?node.getAttribute('data-message-model-slug'):'';
        if(ledger.supplement(entry,reported,label))refresh();
      }
      if(tries<delays.length && (needsReport() || needsLabel()))wait();
    }
    function wait(){pending.set(row.key,setTimeout(sample,delays[tries++]));}
    if (pending.size<16) wait();
  }
  function receive(packet) {
    if (!packet?.record) return;
    sync();
    const state=ledger.update(packet);
    if(!state)return;
    checkRendered(state);
    if(packet.record.mode!=='saved' && result(state.row).alert) {
      if(api.current()?.key===state.row.key)ui?.notify(state.row.key);
      if(settings.notify&&!settings.quiet) send?.({type:'notify',row:state.row,lang:settings.lang});
    }
    refresh();
  }
  function pageLabel() {
    if (document.hidden && !pipWin)return;
    sync();
    if(ledger.entries.some(e=>ledger.belongs(e)))return;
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
      const timer=setInterval(()=>{if (!host.isConnected) {clearInterval(timer);themeWatcher.disconnect();stopPending();return;} pageLabel();},2200);
      theme=api.theme();
      themeWatcher=new MutationObserver(()=>{
        const next=api.theme();
        if(theme!==next && settings.theme==='system')refresh();
        theme=next;
      });
      themeWatcher.observe(document.documentElement,{attributes:true,attributeFilter:['class','style']});
      document.addEventListener('visibilitychange',pageLabel);
      window.addEventListener('popstate',pageLabel);
      window.navigation?.addEventListener('navigatesuccess',pageLabel);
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
