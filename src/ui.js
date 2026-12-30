import {result,display,receipt,overview,base} from './model.js';
import {translator} from './i18n.js';
import {icon,logo} from './icons.js';
import css from './ui.css';

export const defaults = {lang:'system',theme:'system',left:false,quiet:false,show:true,compact:false,notify:false,ask:false};
export function preferences(p) {
  const out = {...defaults};
  for (const k of Object.keys(defaults)) if (typeof defaults[k] === 'boolean' && typeof p?.[k] === 'boolean') out[k] = p[k];
  if (['zh','en','system'].includes(p?.lang)) out.lang=p.lang;
  if (['light','dark','system'].includes(p?.theme)) out.theme=p.theme;
  return out;
}
export const stamp = date => new Date(date).toTimeString().slice(0,8);
const observed=s=>s.source==='runtime'?s.value:display(s.value);

export function elementFactory(doc) {
  function el(tag,cls,...children) {
    const n=doc.createElement(tag);
    if (cls) n.className=cls;
    for (const child of children) if (child != null && child !== false) n.append(child);
    return n;
  }
  function button(cls,label,act,...children) {
    const n=el('button',cls,...children);
    n.type='button'; n.setAttribute('aria-label',label); n.title=label;
    n.addEventListener('click',act);
    return n;
  }
  return {el,button,span:(cls,...children)=>el('span',cls,...children), ico:(n,s)=>icon(n,s,doc)};
}

export function panel(root,api,mode='page') {
  const doc=root.ownerDocument, win=doc.defaultView;
  const {el,button,span,ico}=elementFactory(doc);
  const sheet=el('style'); sheet.textContent=css;
  const glass=el('section','sayswho '+mode);
  const screen=el('div','screen'), live=el('div','visually-hidden');
  live.setAttribute('role','status'); live.setAttribute('aria-live','polite');
  glass.append(screen,live); root.append(sheet,glass);
  const floating=mode==='page', isPopup=mode==='popup';
  let opened=!floating,view='home',disclose=false,selected='',notice='',timer,snack='',feedbackTimer;
  let activeChoice='',drag=false,pos=null,placing=false;
  let priorView='',priorDetails=false,priorRow='',priorPrefs;
  let t=translator('system'), prefs;
  function action(name,label,fn) { const n=button('tool',t(label),fn,ico(name,17)); n.dataset.key=label;return n; }
  function go(place='home',key='') {
    view=place; selected=key; disclose=false; opened=true; notice=''; snack='';
    render(); const card=screen.querySelector('.card'); if(card) card.focus({preventScroll:true});
  }
  function minimize(restoreFocus=true) {
    opened=!floating; view='home'; selected=''; notice=''; disclose=false; render();
    if(restoreFocus)screen.querySelector('.pill')?.focus({preventScroll:true});
  }
  function message(text) {
    win.clearTimeout(feedbackTimer); snack=text; live.textContent=text;
    const tip=el('div','snack',snack); screen.querySelector('.snack')?.remove(); screen.append(tip);
    feedbackTimer=win.setTimeout(()=>{ snack=''; tip.remove(); },2100);
  }
  async function copy(r) {
    try {
      const text=JSON.stringify(receipt(r),null,2);
      await win.navigator.clipboard.writeText(text); message(t('copied'));
    } catch { message(t('copyFailed')); }
  }
  function sourcePair(row,s) {
    const value=s.code==='conflict'?t('multi'):observed(s);
    const to=s.source==='label'?'answer':s.source;
    const saved=row.mode==='saved';
    const firstLabel=saved ? row.serverRequest?'savedRequest':row.savedDefault?'savedDefault':'answer' : 'requested';
    const firstValue=saved ? row.serverRequest || row.savedDefault || (s.source==='resolved'?row.label:'') : row.requested;
    const left=span('route-key',t(firstLabel)), right=span('route-key',t(to));
    const first=el('strong','route-value',display(firstValue));
    first.title=firstValue||t('noData');
    const second=el('strong','route-value accent',value); second.title=s.value||t('noData');
    const extra=row.phase==='complete' && s.source!=='reported' &&
      (row.reported || row.ask==='auto' || row.ask==='manual');
    const mismatch=extra && row.reported && !['conflict','partial','task'].includes(s.code) &&
      ['resolved','completed','recovered'].includes(s.source) && base(row.reported)!==base(s.value);
    const claim=extra?el('div','route-row claim',span('route-key',t(mismatch?'claimDiff':'reported')),
      el('strong','route-value',row.reported?display(row.reported):t('notReported'))):null;
    if(mismatch)claim.dataset.tone='caution';
    return el('div','route',
      (!saved || firstValue)?el('div','route-row',left,first):null,el('div','route-row',right,second),
      claim);
  }
  function fields(row) {
    const data = [
      ['model',row.requested],
      ['resolved_model_slug',row.resolved.join(' / ')],
      ['server_ste_metadata.model_slug',row.server.join(' / ')],
      ['assistant.metadata.model_slug',row.label],
      ['data-message-model-slug',row.pageLabel],
      ['turn_analytics.server_ste_metadata.resolved_model_slug',row.turnResolved?.join(' / ')],
      ['turn_analytics.server_ste_metadata.model_slug',row.turnServer?.join(' / ')],
      ['response.completed.model',row.completed?.join(' / ')],
      ['response.created.model',row.created],
      ['default_model_slug',row.savedDefault],
      ['requested_model_slug',row.serverRequest],
      ['user.metadata.resolved_model_slug',row.inputRoutes?.join(' / ')],
      ['saved.metadata.resolved_model_slug',row.recovered],
      ['runtime',row.runtime],
      ['self_report',row.reported],
      ['model_question',row.ask],
      ['openai-model · x-openai-model',row.header.join(' / ')],
      ['thinking_effort',row.effort],
      ['did_auto_switch_to_reasoning',row.automatic ? 'true' : ''],
      ['multi_stage_hint',row.task?'true':'']
    ];
    if (row.phase === 'label') data.splice(0,data.length,['data-message-model-slug',row.label]);
    const table=el('dl','fields');
    for (const [i,[key,v]] of data.entries()) {
      if (!v && (i>3 || row.mode==='saved')) continue;
      table.append(el('dt','',key),el('dd',v?'':'absent',v||t('noData')));
    }
    const trigger=button('row full evidence',t('sources'),()=>{
      disclose=!disclose; render();
      if(disclose) screen.querySelector('.evidence')?.scrollIntoView({block:'nearest'});
    },ico('evidence',16),span('grow',t('sources')),span('transport',['page','saved'].includes(row.mode)?t(row.mode):row.mode.toUpperCase()),ico(disclose?'down':'details',14));
    trigger.dataset.key='evidence'; trigger.setAttribute('aria-expanded',String(disclose));
    return el('div','inspector',trigger,disclose?table:null,
      disclose?button('copy full',t('copy'),()=>copy(row),ico('copy',15),t('copy')):null);
  }
  function report(row) {
    const s=result(row);
    const head=el('div','status-head',span('symbol',ico(s.tone,21)),
      el('div','status-text',el('h2','',t(s.code)),row && row.phase!=='label'?
        span('subtle time',stamp(row.at),row.effort?' · '+row.effort:''):null));
    const body=el('div','report',head,row?sourcePair(row,s):null,el('p','explain',t(s.code,true)));
    body.dataset.tone=s.tone;
    if(!api.demo && !isPopup && ['selfOnly','selfDiff','unconfirmed','unknown','savedLabel','runtimeOnly','labelDiff','serverDiff','headerOnly','headerDiff','label','createdOnly'].includes(s.code)) {
      const links=el('div','follow-up');
      if(!prefs.ask && !row.reported)
        links.append(button('text-link ask-prefs',t('ask'),()=>{go('settings');screen.querySelector('[data-key="ask"]')?.focus();},t('ask'),ico('details',14)));
      if(api.lab)links.append(button('text-link check-lab',t('lab'),e=>{if(e.isTrusted)api.lab();},t('lab'),ico('arrow',14)));
      if(links.childElementCount)body.append(links);
    }
    if (row && row.phase!=='label' && row.mode!=='page' && api.rows().length>1 && !isPopup) {
      const rows=api.rows(), idx=rows.findIndex(r=>r.key===row.key);
      const prev=action('left','prev',()=>go('home',rows[idx+1]?.key));
      const next=action('details','next',()=>go('home',idx===1?'':rows[idx-1]?.key));
      prev.disabled=idx<0||idx===rows.length-1; next.disabled=idx<=0;
      head.append(el('div','pager',prev,next));
    }
    return el('div','report-content',body,row ? fields(row) : null);
  }
  function toggle(k,label,onChange,sub='') {
    const b=button('row full toggle',t(label),onChange || (e=>{if(k!=='ask'||e.isTrusted)api.set({[k]:!prefs[k]});}),
      el('div','grow',span('control-name',t(label)),sub?el('p','small',t(sub)):null),
      span('switch',span('knob')));
    b.dataset.key=k; b.setAttribute('role','switch'); b.setAttribute('aria-checked',String(!!prefs[k]));
    return b;
  }
  function choices(k,label,items) {
    const group=el('div','seg');
    for(const item of items) {
      const name=item==='en'?'English':item==='zh'?'中文':t(item);
      const n=button('choice',name,()=>api.set({[k]:item}),name);
      n.setAttribute('aria-pressed', String(prefs[k]===item)); n.dataset.key=k+item;
      group.append(n);
    }
    return el('div','row',span('grow',t(label)),group);
  }
  function settings() {
    return el('div','options',
      choices('theme','theme',['system','light','dark']),choices('lang','language',['system','zh','en']),
      !api.demo?toggle('ask','ask',null,'askInfo'):null,
      floating?toggle('compact','mini'):null,
      floating?toggle('left','dock',()=>{pos=null;api.set({left:!prefs.left});}):null,
      floating?toggle('quiet','quiet',null,'quietInfo'):null,
      pos?button('text-link',t('reset'),()=>{pos=null;render();},t('reset')):null,
      el('p','small pad',t('privacy')+' '+t('memory')));
  }
  function history() {
    const rows=api.rows();
    const list=el('div','list');
    if (!rows.length) list.append(el('p','empty',t('empty')));
    for (const [i,row] of rows.entries()) {
      const s=result(row);
      const initial=row.mode==='saved'?row.serverRequest || row.savedDefault || (s.source==='resolved'?row.label:''):row.requested;
      const name=(initial?display(initial)+(s.source==='runtime'?' · ':' → '):'')+observed(s);
      const item=button('row full history-item',name+' '+t(s.code),()=>go('home',i?row.key:''),
        span('dot'),el('div','grow',span('history-name',name),span('small',t(s.code))),
        span('time',stamp(row.at)),ico('details',14));
      item.dataset.tone=s.tone;item.dataset.key=row.key;list.append(item);
    }
    const {routed,total,agree,paired,changed}=overview(rows);
    const metric=(key,value)=>el('div','metric',span('small',t(key)),el('strong','',value));
    const summary=el('div','counts',metric('finalCount',routed+' / '+total),metric('changedCount',String(changed)),
      paired?metric('agreeCount',agree+' / '+paired):null);
    return el('div','history',total?summary:null,list,el('p','small pad',t('memory')),
      rows.length?button('clear',t('clear'),()=>{api.clear();go();},ico('clear',15),t('clear')):null);
  }
  function card(row) {
    const title=view==='history'?'recent':view==='settings'?'settings':'brand';
    const header=el('header','bar',
      view==='home'&&!selected?logo(doc):action('back','back',()=>go(selected?'history':'home')),
      el('h1','grow',view==='home'?(selected?t('history'):'SaysWho'):t(title)),
      api.demo?span('demo-tag',t('demo')):null);
    if(view==='home') {
      if (selected) header.append(button('text-link',t('latest'),()=>go(),t('latest')));
      if (api.pip && !selected) header.append(action('pip','detached',async()=>{
        try { await api.pip(); minimize(); } catch { message(t('pinFailed')); }
      }));
      if (!isPopup) header.append(action('settings','settings',()=>go('settings')));
    }
    if (floating) header.append(action('close','close',minimize));
    const content=view==='history'?history():view==='settings'?settings():(api.available?.()===false?null:report(row));
    const outer=el('div','card',header,content);
    outer.tabIndex=-1;
    outer.setAttribute('aria-label',t(title));outer.setAttribute('role','region');
    if (view==='home' && isPopup && api.popupBody) outer.append(api.popupBody({toggle,t,message,go}));
    if (view==='home' && !isPopup) {
      const recent=button('link',t('recent'),()=>go('history'),ico('clock',15),t('recent'),api.rows().length?span('num',String(api.rows().length)):null);
      recent.dataset.key='recent';
      outer.append(el('footer','foot',span('local',ico('shield',14),t('local')),recent));
    }
    return outer;
  }
  function pill(row) {
    const s=result(row);
    const shortValue=observed(s).replace(' · Work','');
    const showValue=['label','different','liveDiff','unconfirmed','serverDiff','headerDiff','auto','unknown','savedDiff','savedRoute','savedLabel','savedClaim','labelDiff','createdOnly','selfDiff','selfOnly','inputDiff','inputSame','recoveredSame','recoveredDiff','runtimeOnly','mixed'].includes(s.code) && s.value;
    const brief=s.code==='same'?display(s.value):s.code==='running'?(row?.requested?display(row.requested):t('processing')):
      s.code==='waiting'?'SaysWho':showValue?t(s.code)+' · '+shortValue:t(s.code);
    const mini=prefs.compact && s.code!=='different';
    const info=t('expand')+' · '+t(s.code);
    const b=button('pill'+(mini?' tiny':''),info,()=>go(),
      mini?logo(doc):span('dot'), mini?span('dot'):span('summary',brief),
      !mini&&s.code==='same'?ico('good',14):!mini&&s.tone==='warn'?ico('warn',16):!mini?ico('down',13):null);
    b.dataset.tone=s.tone; b.dataset.key='pill'; b.setAttribute('aria-expanded','false');
    if(['running','handoff'].includes(row?.phase))b.dataset.busy='true';
    return b;
  }
  const motion=win.matchMedia('(prefers-reduced-motion: no-preference)');
  function reveal(node,offset='translateY(5px)') {
    if(motion.matches && node?.animate)node.animate([{opacity:.42,transform:offset},{opacity:1,transform:'none'}],
      {duration:210,easing:'cubic-bezier(.22,.76,.24,1)'});
  }
  function render() {
    prefs=preferences(api.prefs());t=translator(prefs.lang);
    glass.lang=t.lang;glass.dataset.theme=prefs.theme;glass.dataset.side=prefs.left?'left':'right';
    if (prefs.theme==='system' && api.theme?.()) glass.dataset.theme=api.theme();
    const focus=root.activeElement?.dataset?.key;
    const oldScroll=screen.querySelector('.card')?.scrollTop || 0;
    const wasOpen=!!screen.querySelector('.card');
    const row=api.rows().find(r=>r.key===selected)||api.current();
    const shown=opened&&row && row.key===selected;
    if(selected&&!shown) selected='';
    const current=result(row);
    glass.dataset.tone=current.tone;
    const statusChange=current.code!==activeChoice;
    if (statusChange) {
      activeChoice=current.code; live.textContent=t(current.code);
    }
    if (floating&&!prefs.show) {screen.replaceChildren();return;}
    screen.replaceChildren(opened?card(row):pill(row));
    if (notice && !opened && !prefs.quiet && row?.key===notice && current.alert) {
      const alert=el('div','notice',button('notice-button',t('warning'),()=>go(),span('symbol',ico('warn',19)),
        el('div','grow',el('strong','',t('different')),el('p','',display(row.requested)+' → '+display(current.value)))),
        action('close','toastClose',()=>{notice='';render();}));
      screen.append(alert);
    }
    if(snack)screen.append(el('div','snack',snack));
    const item=screen.querySelector('.card');
    const navigation=priorView!==view || priorRow!==selected;
    if(item) {
      if(!navigation)item.scrollTop=oldScroll;
      if(wasOpen) {
        item.style.animation='none';
        if(navigation)reveal(item.children[1],view==='home'?'translateX(-7px)':'translateX(9px)');
        else if(disclose && !priorDetails)reveal(item.querySelector('.fields'));
        else if(statusChange)reveal(item.querySelector('.status-head'));
      }
      if(priorPrefs && motion.matches)for(const control of item.querySelectorAll('.toggle[data-key]')){
        const key=control.dataset.key;
        if(priorPrefs[key]!==prefs[key])control.querySelector('.knob')?.animate?.(
          [{transform:'translateX('+(prefs[key]?2:16)+'px)'},{transform:'translateX('+(prefs[key]?16:2)+'px)'}],
          {duration:190,easing:'cubic-bezier(.22,.8,.28,1)'});
      }
    } else if(wasOpen || statusChange)reveal(screen.querySelector('.summary'),'translateY(2px)');
    priorView=view;priorDetails=disclose;priorRow=selected;priorPrefs=prefs;
    if (focus) [...screen.querySelectorAll('[data-key]')].find(n=>n.dataset.key===focus)?.focus({preventScroll:true});
    place();
  }
  function place() {
    if(!floating || placing) return;
    placing=true;
    win.requestAnimationFrame(()=>{
      const l=win.innerWidth,h=win.innerHeight,w=screen.offsetWidth,b=screen.offsetHeight;
      const x=pos ? pos[0] : prefs.left ? 18 : l-w-18;
      const y=pos ? pos[1] : 72;
      glass.style.left=Math.max(8,Math.min(x,l-w-8))+'px';
      glass.style.top=Math.max(8,Math.min(y,h-b-8))+'px';
      const tip=screen.querySelector('.notice');
      if(tip) {
        const current=glass.getBoundingClientRect();
        const left=Math.max(8,Math.min(current.right-tip.offsetWidth,l-tip.offsetWidth-8));
        tip.style.left=(left-current.left)+'px';
        tip.style.right='auto';
        if(current.bottom+tip.offsetHeight+18>h) {tip.style.bottom='calc(100% + 10px)';tip.style.top='auto';}
        else {tip.style.top='calc(100% + 10px)';tip.style.bottom='auto';}
      }
      glass.style.visibility='visible';placing=false;
    });
  }
  if (floating) {
    glass.style.visibility='hidden';
    let offset=null;
    win.addEventListener('resize',place,{passive:true});
    const observer=new ResizeObserver(place); observer.observe(screen);
    glass.addEventListener('pointerdown',e=>{
      if(e.button!==0||(!e.target.closest('.pill') && (!e.target.closest('.bar') || e.target.closest('button'))))return;
      const rect=glass.getBoundingClientRect();
      offset=[e.clientX,e.clientY,rect.left,rect.top,e.pointerId];drag=false;
    });
    win.addEventListener('pointermove',e=>{
      if(!offset || e.pointerId!==offset[4])return;
      const dx=e.clientX-offset[0],dy=e.clientY-offset[1];
      if(!drag && dx*dx+dy*dy<36)return;
      drag=true;pos=[offset[2]+dx,offset[3]+dy];place();
    },{passive:true});
    const release=()=>{offset=null; if(drag)win.setTimeout(()=>{drag=false;},240);};
    win.addEventListener('pointerup',release);win.addEventListener('pointercancel',release);
    win.addEventListener('blur',release);
    glass.addEventListener('click',e=>{if(drag){e.preventDefault();e.stopPropagation();drag=false;}},true);
    doc.addEventListener('pointerdown',e=>{if(opened&&!e.composedPath().includes(root.host||glass)&&!drag) {
      opened=false;notice='';selected='';view='home';disclose=false;render();
    }},true);
  }
  glass.addEventListener('keydown',e=>{
    if(e.key==='Escape' && view!=='home') {e.stopPropagation();go();}
    else if(e.key==='Escape' && floating && opened){e.stopPropagation();minimize();}
  });
  function notify(key) {
    win.clearTimeout(timer);
    if (!opened && !prefs.quiet && floating) {
      notice=key;timer=win.setTimeout(()=>{notice='';render();},9400);
    }
  }
  render();
  return {render,notify,open:()=>go(),minimize,go,glass};
}
