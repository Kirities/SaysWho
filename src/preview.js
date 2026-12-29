import {panel,elementFactory,preferences} from './ui.js';
import {translator} from './i18n.js';
import {logo} from './icons.js';
import {captureBook} from './watch.js';
import {decoder,eventReader} from './stream.js';
const {el,button,ico,span}=elementFactory(document);
let zh=/^zh/i.test(navigator.language), t;
let prefs=preferences({theme:matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light',lang:zh?'zh':'en'});
const tr=(one,two)=>zh?one:two;
let modelBox,active='different',rows=[],timer,bar,pills,chosen;
const samples={
  different:{resolved_model_slug:'gpt-6',model_slug:'gpt-6.3-astra-wm'},
  same:{resolved_model_slug:'gpt-6.3-astra-wm',model_slug:'gpt-6.3-astra-wm'},
  unconfirmed:{model_slug:'gpt-6.3-astra-wm'},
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
  const turn=book.start({requested:request,effort:'high'},'/');chosen=turn;
  const play=()=>{
    const d=decoder(e=>book.apply(turn,e,'sse')),stream=eventReader(d.accept,d.issue);
    const metadata={model_slug:request};
    if(which==='conflict')metadata.resolved_model_slug='gpt-6.2-sol';
    const events=[{message:{author:{role:'assistant'},metadata}},{type:'server_ste_metadata',metadata:samples[which]}];
    for (const ev of events)stream.push('data: '+JSON.stringify(ev)+'\n\n');
    stream.push('data: [DONE]\n\n');stream.end();book.endHTTP(turn);chosen=null;
    modelBox?.render();
  };
  if(delay)timer=setTimeout(play,delay);else play();
}
function init() {
  t=translator(prefs.lang);
  document.documentElement.lang=t.lang;
  document.documentElement.dataset.theme=prefs.theme;
  document.title='Scope · '+tr('交互预览','Interactive preview');
  const brand=el('div','brand',logo(),'Scope',span('tag',tr('交互预览','Preview')));
  const lang=button('nav-tool',zh?'English':'中文',()=>{zh=!zh;prefs.lang=zh?'zh':'en';init();},zh?'English':'中文');
  const theme=prefs.theme==='light'?t('dark'):t('light');
  const swap=button('nav-tool',theme,()=>{prefs.theme=prefs.theme==='light'?'dark':'light';init();},span('moon'),theme);
  bar=el('header','',brand,el('div','tools',lang,swap));
  const headline=el('h1','',tr('每轮回复，','A clearer look'),el('br',''),span('',tr('看清模型标识。','at each reply.')));
  const explain=el('p','blurb',tr('点选一种场景，查看请求和响应的模型标识。展开「检测依据」可以核对原始字段。','Choose a scenario to compare the request and response. Open Evidence to inspect the reported IDs.'));
  pills=el('div','choices');
  for(const [key,title] of [
    ['different',tr('标识不同','Different IDs')],['same',tr('标识一致','Matching IDs')],
    ['unconfirmed',tr('信息不足','Missing route')],['auto',tr('自动模式','Automatic')],
    ['conflict',tr('字段冲突','Conflicting IDs')]]){
    const n=button('option',title,()=>{modelBox.open();simulate(key,580);},span('disc '+key),title);
    n.dataset.option=key;n.setAttribute('aria-pressed',String(key===active));pills.append(n);
  }
  const copy=el('div','intro',headline,explain,pills);
  const slot=el('div','slot');
  const stage=el('div','stage',slot);
  const foot=el('footer','',span('note',ico('shield',15),tr('全部为模拟数据。预览不会连接 ChatGPT，也不会消耗额度。','All data is simulated. No ChatGPT connection or usage.')),span('version','Scope  0.1'));
  document.querySelector('#shell').replaceChildren(bar,el('main','',copy,stage),foot);
  modelBox=panel(slot.attachShadow({mode:'open'}),{
    current:()=>rows[0],rows:()=>rows,prefs:()=>prefs,demo:true,clear(){rows=[];},set(p){prefs=preferences({...prefs,...p});if(p.lang)zh=translator(p.lang).lang==='zh-CN';init();}
  },'preview');
}
simulate('same');simulate('unconfirmed');simulate('different');
init();
