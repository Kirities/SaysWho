import {analyze,inspect,bankDate,candidates,newQuestions} from './lab-analysis.js';
import {icon,logo} from './icons.js';
import license from '../vendor/modeltrace/LICENSE';
const dictionary={
  title:['模型行为自测','Model behavior test'],
  intro:['对比三组数字的生成习惯，看看它们与哪些参考样本更接近。结果只描述这三次回答，无法验证过去的对话。','Compare three number sequences with reference samples. This describes the three test replies only. It cannot identify the model behind an earlier chat.'],
  fee:['本地分析免费。由你手动发送 3 条消息，可能占用正常额度。','Local analysis is free. You send three messages manually. Your normal usage limits may apply.'],
  prompt:['复制测试题','Copy the prompt'], paste:['粘贴这次回复','Paste the reply'], pasted:['已粘贴','Pasted'],
  field:['只粘贴模型返回的数字序列，不要粘贴聊天记录或密钥。','Paste the numbers only. Do not paste a conversation or an API key.'],
  action:['复制题目','Copy prompt'], again:['重新开始','Start over'],confirm:['清空并重新开始','Clear and restart'], clearHint:['再按一次将清空当前自测。','Press again to clear this test.'],
  step:['第','Step'], unit:['组',''], context:['使用同一个模型和推理级别，每组单独开新对话。若使用了代码工具生成数字，请舍弃这次回答。','Keep the model and reasoning setting the same. Start a fresh chat for each. Discard any reply generated with code.'],
  langNote:['','The reference prompts stay in Chinese to keep the test conditions comparable.'],
  local:['离线计算','Offline analysis'], recorded:['个有效数字','valid numbers'], valid:['可用于比对','Ready'], next:['下一组','Next sample'], test:['查看自测报告','Analyze samples'],
  copied:['已复制','Copied'], copyFail:['已选中题目，请手动复制。','Prompt selected. Copy it manually.'], empty:['等待数字序列','Waiting for numbers'], long:['内容过长，只需要本组数字。','Too long. Paste just this sequence.'],
  few:['数字不足，请检查回答是否完整。','Too few numbers. Check for a truncated answer.'], range:['请只使用 1 到 355 的整数。','Use integers from 1 to 355 only.'],
  format:['只接受整数和常见分隔符，请移除文字。','Remove other text. Use integers and ordinary separators.'],pattern:['数字规律过强。这组回答不适合比对。','This sequence is too repetitive or ordered to compare.'],
  missing:['请先完成三组测试。','Complete all three samples.'],duplicate:['有两组数字相同。请分别生成三份独立回答。','Two sequences are identical. Generate three independent replies.'],
  invalid:['本次无法计算，请检查输入后重试。','Analysis failed. Check your inputs and try again.'],
  pending:['正在本机比对…','Comparing locally…'], outcome:['本次自测','Your results'],
  inconclusive:['证据不足','Inconclusive'], inconclusiveDetail:['结果未达到参考库的区分条件，不指定具体模型。','The scores did not meet the decision thresholds. No model was selected.'],
  closer:['行为最接近','Closest behavior'], ranking:['候选权重','Candidate weights'],units:['参考库','Reference bank'],
  disclaimer:['权重来自统计模型，不能当作真实身份的概率。提示语、推理级别、版本更新和样本库覆盖范围都可能影响排名。','Scores are statistical weights, not identity guarantees. Prompt wording, reasoning settings, version updates and missing candidates can all affect the ranking.'],
  unknown:['未知来源','Unknown source'], revise:['检查输入','Review inputs'], copyResult:['复制简报','Copy summary'],
  privacy:['输入仅留在当前页面，关闭或刷新即清空。','Inputs stay in this page. Closing or reloading clears them.'],
  about:['数据与许可','Data and license'], explanation:['本页使用 ModelTrace 的测试题、算法和参考库，按其默认规则计算。只接收三组手动粘贴的数字。不同测试可能被路由到不同模型。','Uses the ModelTrace prompts, algorithm and reference bank with their default decision rules. The tests could themselves be routed to different models. Only three manually pasted number lists are accepted.'],
  models:['个候选模型','candidates'], back:['上一步','Back'], clean:['不包含原始数字','No raw numbers'], read:['复制不可用，请手动选取下方简报。','Copy unavailable. Select the summary below.']
};
const shell=document.getElementById('shell');
let zh=/^zh/.test(navigator.language);
const t=k=>dictionary[k]?.[zh?0:1] ?? k;
const texts=['','',''];let step=0, questions=newQuestions(), report=null, busy=false, confirming=false;
const el=(name,cls,...kids)=>{
  const node=document.createElement(name);node.className=cls;
  for(const kid of kids)if(kid!==null && kid!==undefined && kid!==false)node.append(kid);
  return node;
};
function btn(name,cls,act,...kids) {
  const node=el('button',cls,...(kids.length?kids:[name]));
  node.type='button'; node.setAttribute('aria-label',name);node.onclick=act;return node;
}
function reset(){
  if(busy)return;
  if(!confirming&&texts.some(Boolean)){
    confirming=true;render();
    setTimeout(()=>{if(confirming){confirming=false;const n=document.querySelector('.reset');if(n){n.textContent=t('again');n.setAttribute('aria-label',t('again'));}}},4400);
  }else{step=0;confirming=false;texts.fill('');report=null;questions=newQuestions();render();}
}
function goto(i) {
  if(busy)return;
  step=i;confirming=false;render();
}
function check(i) {return inspect(texts[i],questions[i].expected_count);}
function identity() {
  const n=logo();
  return el('div','brand',n,'SaysWho');
}
function promptBox() {
  const q=questions[step];
  const content=el('div','prompt',q.prompt);
  content.tabIndex=0;
  const hint=el('p','error');
  const copy=btn(t('action'),'copy',async()=>{
    try {
      await navigator.clipboard.writeText(q.prompt);
      copy.replaceChildren(icon('good',15),t('copied'));
      setTimeout(()=>copy.replaceChildren(icon('copy',15),t('action')),1800);
    }catch{
      const r=document.createRange();r.selectNodeContents(content);
      window.getSelection().removeAllRanges();window.getSelection().addRange(r);hint.textContent=t('copyFail');
    }
  },icon('copy',15),t('action'));
  return el('section','question',el('div','row',el('h2','',t('prompt')),copy),el('p','instruction',t('context')),
    zh?null:el('p','instruction',t('langNote')),content,hint);
}
function inputBox(){
  const inp = el('textarea','');
  inp.id='sample';inp.placeholder=t('field');inp.rows=6;inp.spellcheck=false;inp.maxLength=13001;inp.autocomplete='off';
  inp.setAttribute('aria-label',t('paste'));inp.value=texts[step];
  const hint=el('p','feedback');hint.setAttribute('role','status');
  const score=el('span','input-size');
  const prev=btn(t('back'),'back',()=>goto(step-1),icon('left',15),t('back'));
  prev.disabled=step===0;
  const advance=btn(step===2?t('test'):t('next'),'go',ready,step===2?t('test'):t('next'),icon('arrow',16));
  function update() {
    const data=check(step);
    advance.disabled=!!data.error||busy;
    score.textContent=data.size+' / '+questions[step].expected_count;
    hint.className='feedback '+(data.error===''?'valid':data.error!=='empty'?'error':'');
    hint.textContent=t(data.error || 'valid');
    document.querySelector('[data-index="'+step+'"]')?.classList.toggle('done',!data.error);
  }
  function ready(){
    if(busy || check(step).error)return;
    if(step<2){goto(step+1);return;}
    const bad=texts.findIndex((_,i)=>check(i).error);
    if(bad!==-1){goto(bad);return;}
    busy=true;advance.disabled=true;prev.disabled=true;inp.readOnly=true;
    advance.textContent=t('pending');
    setTimeout(()=>{
      try{ report=analyze(texts,questions);step=3;render(); }
      catch(e){hint.textContent=t(dictionary[e.message]?e.message:'invalid');hint.className='error';advance.disabled=false;prev.disabled=false;inp.readOnly=false;advance.textContent=t('test');}
      finally{busy=false;}
    },55);
  }
  inp.oninput=()=>{texts[step]=inp.value;update();};
  update();
  return el('section','input',el('div','row',el('h2','',t('paste')),score),inp,hint,
    el('div','row flow',prev,advance));
}
function results(){
  const summary=el('div','analysis',el('div','label',t('outcome')),
    el('h2','answer',report.accepted?t('closer')+' · '+report.accepted:t('inconclusive')),
    el('p','instruction',report.accepted?t('intro'):t('inconclusiveDetail')));
  const points=el('div','points',el('h3','',t('ranking')));
  for(const row of [...report.rows,{id:t('unknown'),weight:report.unknown}]){
    const value=(row.weight*100).toFixed(1);
    const fill=el('span','fill');fill.style.width=value+'%';
    points.append(el('div','data-row',el('span','',row.id),el('div','track',fill),el('b','',value+'%')));
  }
  const fallback=el('div','fallback');
  const copy=btn(t('copyResult'),'go',async()=>{
    const payload=JSON.stringify({scope:'behavior-only',modeltrace:bankDate,...report},null,2);
    try{await navigator.clipboard.writeText(payload);copy.textContent=t('copied');}
    catch{fallback.replaceChildren(el('p','',t('read')),el('pre','',payload));}
  });
  return el('div','result',summary,points,el('p','instruction',t('disclaimer')),
    el('div','row flow',btn(t('revise'),'back',()=>goto(0),icon('left',15),t('revise')),copy),fallback);
}
function render(){
  document.documentElement.lang=zh?'zh-CN':'en';document.title='SaysWho · '+t('title');
  const top=el('header','row',identity(),el('div','actions',
    btn(zh?'English':'简体中文','back',()=>{if(!busy){zh=!zh;render();}}),
    btn(t(confirming?'confirm':'again'),'reset',reset)));
  const intro=el('section','intro',el('h1','',t('title')),el('p','',t('intro')),el('div','fee',icon('idle',15),t('fee')));
  const steps=el('nav','steps');
  questions.forEach((q,i)=>{
    const title=zh?'第 '+(i+1)+' 组':'Sample '+(i+1);
    const tab=btn(title,'step'+(!check(i).error?' done':''),()=>goto(i),el('span','count',String(i+1)),title);
    tab.dataset.index=i;tab.setAttribute('aria-pressed',String(i===step));steps.append(tab);
  });
  const footer=el('details','license',el('summary','',t('about')+'   ·   ModelTrace  /  '+bankDate+'   ·   '+candidates+' '+t('models')),
    el('p','',t('explanation')),el('pre','',license));
  shell.replaceChildren(top,el('main','',intro,el('div','paper',step===3?results():el('div','body',steps,promptBox(),inputBox())),
    el('div','privacy',icon('shield',16),t('privacy')),footer));
}
render();
