import {panel,elementFactory,preferences} from './ui.js';
import {translator} from './i18n.js';
import {logo} from './icons.js';
import {captureBook} from './watch.js';
import {decoder,eventReader} from './stream.js';
const {el,button,span}=elementFactory(document);
let zh=/^zh/i.test(navigator.language), t;
let prefs=preferences({theme:matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light',lang:zh?'zh':'en'});
const tr=(one,two)=>zh?one:two;
let modelBox,active='different',rows=[],timer,bar,pills,chosen;
const samples={
  different:{resolved_model_slug:'gpt-6',model_slug:'gpt-6.3-astra-wm'},
  same:{resolved_model_slug:'gpt-6.3-astra-wm',model_slug:'gpt-6.3-astra-wm'},
  unconfirmed:{model_slug:'gpt-6.3-astra-wm'},
  self:{},
  auto:{model_slug:'gpt-6.2-sol',resolved_model_slug:'gpt-6.2-sol',did_auto_switch_to_reasoning:true},
  conflict:{model_slug:'gpt-6',resolved_model_slug:'gpt-6'}
};
const book=captureBook(raw=>{
  const {record}=JSON.parse(raw);
  rows=[record,...rows.filter(x=>x.key!==record.key)].slice(0,36);
  modelBox?.render();
});
function simulate(which,delay=0) {
  if (timer) {clearTimeout(timer); timer=null;}
  if(chosen)book.finish(chosen,'cancelled');
  active=which;
  [...(pills?.children||[])].forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.option===active)));
  const request=which==='auto'?'auto':'gpt-6.3-astra-wm';
  const turn=book.start({requested:request,effort:'high',ask:which==='self'?'auto':''},'/');chosen=turn;
  const play=()=>{
    const d=decoder(e=>book.apply(turn,e,'sse'),undefined,()=>which==='self'),stream=eventReader(d.accept,d.issue);
    const metadata={model_slug:request};
    if(which==='conflict')metadata.resolved_model_slug='gpt-6.2-sol';
    const events=[{message:{author:{role:'assistant'},metadata}},{type:'server_ste_metadata',metadata:samples[which]}];
    if(which==='self')events[0].message.content={content_type:'text',parts:['SaysWho: GPT-6']};
    for (const ev of events)stream.push('data: '+JSON.stringify(ev)+'\n\n');
    stream.push('data: [DONE]\n\n');stream.end();book.endHTTP(turn);chosen=null;
  };
  if(delay)timer=setTimeout(play,delay);else play();
}
function init() {
  t=translator(prefs.lang);
  document.documentElement.lang=t.lang;
  document.documentElement.dataset.theme=prefs.theme;
  document.title='SaysWho · '+tr('交互预览','Interactive preview');
  const brand=el('div','brand',logo(),'SaysWho',span('tag',tr('交互预览','Preview')));
  const lang=button('nav-tool',zh?'English':'中文',()=>{zh=!zh;prefs.lang=zh?'zh':'en';init();},zh?'English':'中文');
  const theme=prefs.theme==='light'?t('dark'):t('light');
  const swap=button('nav-tool',theme,()=>{prefs.theme=prefs.theme==='light'?'dark':'light';init();},span('moon'),theme);
  bar=el('header','',brand,el('div','tools',lang,swap));
  const headline=el('h1','',tr('这条回复，','Which model'),el('br',''),span('',tr('谁答的？','answered?')));
  const explain=el('p','blurb',tr('选一个场景，对比请求和回复中的模型标识。','Choose a scenario to compare model IDs.'),el('br',''),
    tr('展开「检测依据」，查看原始字段。','Open Evidence to see the reported fields.'));
  pills=el('div','choices');
  for(const [key,title] of [
    ['different',tr('标识不同','Different IDs')],['same',tr('标识一致','Matching IDs')],
    ['self',tr('模型自报','Self-report')],['auto',tr('自动模式','Automatic')],
    ['unconfirmed',tr('缺少路由','Missing route')],['conflict',tr('字段冲突','Conflicting IDs')]]){
    const n=button('option',title,()=>{modelBox.open();simulate(key,400);},span('disc '+key),title);
    n.dataset.option=key;n.setAttribute('aria-pressed',String(key===active));pills.append(n);
  }
  const copy=el('div','intro',headline,explain,pills);
  const slot=el('div','slot');
  const stage=el('div','stage',slot);
  document.querySelector('#shell').replaceChildren(bar,el('main','',copy,stage));
  modelBox=panel(slot.attachShadow({mode:'open'}),{
    current:()=>rows[0],rows:()=>rows,prefs:()=>prefs,demo:true,clear(){rows=[];},set(p){prefs=preferences({...prefs,...p});if(p.lang)zh=translator(p.lang).lang==='zh-CN';init();}
  },'preview');
}
simulate('same');simulate('unconfirmed');simulate('different');
init();
