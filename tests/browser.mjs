import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const out=path.resolve('test-results');
await mkdir(out,{recursive:true});
const ext=path.resolve('dist/extension');
const a='gpt-6.3-astra-wm',b='gpt-6';
const privateText='PRIVATE_MESSAGE_NEVER_INCLUDE';
const seen=[],errors=[];
const enc=v=>'data: '+JSON.stringify(v)+'\r\n\r\n';
const sample=(route,request=a)=>enc({message:{id:'answer',author:{role:'assistant'},metadata:{model_slug:request},
  content:{parts:['I used '+request,privateText,JSON.stringify({resolved_model_slug:a})]}}})
  +enc({type:'server_ste_metadata',metadata:{model_slug:request,...(route?{resolved_model_slug:route}:{})}})+'data: [DONE]\n\n';
const fixtures={
  runtime:enc({type:'turn_analytics',metadata:{harness:'Harmony'}})+'data: [DONE]\n\n',
  nested:enc({type:'turn_complete',turn_analytics:{server_ste_metadata:{model_slug:a,resolved_model_slug:b}}})+'data: [DONE]\n\n',
  echo:enc({type:'server_ste_metadata',metadata:{model_slug:a}})+enc({message:{author:{role:'assistant'},metadata:{model_slug:b}}})+'data: [DONE]\n\n',
  rendered:enc({message:{id:'late-answer',author:{role:'assistant'},metadata:{}}})+'data: [DONE]\n\n',
  self:enc({message:{id:'self-reply',author:{role:'assistant'},metadata:{model_slug:a},content:{parts:[privateText+'\nSaysWho: GPT-6']}}})+'data: [DONE]\n\n',
  paired:enc({message:{id:'pair-reply',author:{role:'assistant'},metadata:{model_slug:a,resolved_model_slug:a},content:{parts:[privateText+'\nSaysWho: GPT-6.3 Astra']}}})+'data: [DONE]\n\n',
  match:sample(a),diff:sample(b),absent:sample(null),auto:sample(b,'auto'),privacy:sample(null),
  handoff:enc({type:'stream_handoff'})+enc({type:'subscribe_ws_topic',topic_id:'sample_topic'}),
  json:JSON.stringify({message:{author:{role:'assistant'},metadata:{model_slug:a,resolved_model_slug:b}}}),
  failed:'unavailable',
};
const context=await chromium.launchPersistentContext('',{
  executablePath:process.env.CHROMIUM_PATH||undefined,channel:'chromium',headless:true,
  args:['--disable-extensions-except='+ext,'--load-extension='+ext],
  locale:'zh-CN',viewport:{width:1230,height:790},colorScheme:'light',reducedMotion:'reduce'
});
const fixtureHTML='<!doctype html><html lang="zh-CN"><head><title>Local fixture</title><style>body{font:15px sans-serif;margin:40px;max-width:480px}html.dark{background:#16171c;color:white}</style></head><body><main><h1>Chat test fixture</h1><div id="old" data-message-author-role="assistant" data-message-model-slug="gpt-6.2-sol">Synthetic prior message</div><textarea aria-label="Draft" id="draft">untouched</textarea></main></body></html>';
const tick=(p,selector)=>p.locator(selector).first().waitFor({state:'visible',timeout:5000});
const expectText=async (p,sel,t)=>{await p.locator(sel).filter({hasText:t}).first().waitFor({state:'visible',timeout:5700});};
function watch(p) {p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6000);}
async function request(p,kind,via='',expected=a){
  const got=await p.evaluate(async({kind,via,expected,privateText})=>{
    const body=JSON.stringify({model:expected,thinking_effort:'high',messages:[{id:'input-'+kind,author:{role:'user'},content:{parts:[privateText]}}]});
    const url='/backend-api/f/conversation?case='+kind;
    const init={method:'POST',body,headers:{'Content-Type':'application/json','X-Fixture':'untouched'}};
    if(via==='blob')init.body=new Blob([body],{type:'application/json'});
    const response=via==='request'?await fetch(new Request(location.origin+url,init)):await fetch(url,init);
    return [response.status,await response.text()];
  },{kind,via,expected,privateText});
  assert.deepEqual(got,[kind==='failed'?503:200,fixtures[kind]],'page reads its original stream');
}
async function shoot(p,selector,name) {
  const target=p.locator(selector).first();
  await target.waitFor({state:'visible'});
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await target.screenshot({path:out+'/'+name+'.png'});
}
const noOverflow=async p=>{
  const width=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
  assert.ok(width[0]<=width[1]+1,JSON.stringify(width));
};
async function localPage(file,viewport,scheme) {
  const p=await context.newPage();watch(p);
  if(viewport)await p.setViewportSize(viewport);
  if(scheme)await p.emulateMedia({colorScheme:scheme});
  const unexpected=[];
  p.on('request',req=>{if(req.url().startsWith('http'))unexpected.push(req.url());});
  await p.goto(pathToFileURL(path.resolve('dist/'+file)).href);
  assert.equal(unexpected.length,0);
  await noOverflow(p);
  return p;
}
try {
  let sock;
  await context.routeWebSocket('wss://ws.chatgpt.com/**',ws=>{sock=ws;});
  await context.route(/^https?:\/\//,route=>{
    const u=new URL(route.request().url());
    if(u.origin!=='https://chatgpt.com' && u.origin!=='https://example.org') {
      errors.push('unexpected outbound connection to '+u.origin);return route.abort();
    }
    if(route.request().method()==='POST'){
      const k=u.searchParams.get('case');
      seen.push([k,route.request().headers()['x-fixture'],route.request().postDataJSON().messages.at(-1).content.parts[0]]);
      return route.fulfill({status:k==='failed'?503:200,contentType:k==='json'?'application/json':'text/event-stream',body:fixtures[k]});
    }
    if(u.pathname==='/backend-api/conversation/synced'){
      return route.fulfill({contentType:'application/json',body:JSON.stringify({
        current_node:'answered',conversation_id:'synced',mapping:{
          asked:{message:{id:'asked',author:{role:'user'},content:{parts:[privateText+'\nWhich model answered?']}}},
          answered:{parent:'asked',message:{id:'answered',author:{role:'assistant'},content:{parts:[privateText+'\nI am GPT-6.']}}}
        }})});
    }
    if(u.pathname==='/backend-api/conversation/identity'){
      const saved={current_node:'self-reply',conversation_id:'identity',mapping:{
        'self-reply':{message:{id:'self-reply',author:{role:'assistant'},metadata:{model_slug:a,resolved_model_slug:b},
          status:'finished_successfully',content:{parts:[privateText]}}}}};
      return route.fulfill({contentType:'application/json',body:JSON.stringify(saved)});
    }
    return route.fulfill({contentType:'text/html',body:fixtureHTML});
  });
  const p=await context.newPage();watch(p);
  await p.goto('https://chatgpt.com/c/alpha');
  const sw=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:8000});
  const extURL=sw.url().replace(/worker\.js$/,'');
  await expectText(p,'.pill','仅有页面标签');
  const site=await context.newPage();await site.goto('https://example.org/c/alpha');
  assert.equal(await site.locator('#sayswho-route-indicator').count(),0);await site.close();
  await p.bringToFront();
  await p.locator('textarea').focus();
  await request(p,'match');await expectText(p,'.pill','Astra');
  await request(p,'diff','request');await expectText(p,'.pill','模型标识不同');
  await tick(p,'.notice');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'draft');
  await p.locator('.pill').click();await expectText(p,'.card h2','模型标识不同');
  await shoot(p,'.card','report');
  await p.locator('.evidence').click();
  const fields=await p.locator('.fields').innerText();
  assert.ok(fields.includes('resolved_model_slug'));assert.doesNotMatch(fields,/PRIVATE/);
  assert.equal(await p.locator('.route-value').last().innerText(),'GPT‑6');
  await shoot(p,'.card','evidence');
  await p.locator('.evidence').click();
  await p.locator('[data-key="recent"]').click();assert.equal(await p.locator('.history-item').count(),2);
  await p.locator('.history-item').last().click();await expectText(p,'.card h2','模型标识一致');
  await p.locator('.text-link').filter({hasText:'回到最新'}).click();
  await expectText(p,'.card h2','模型标识不同');
  await p.locator('[data-key="settings"]').click();await p.locator('[data-key="themedark"]').click();
  await p.locator('[data-key="langen"]').click();await expectText(p,'h1','Preferences');
  await p.locator('[data-key="back"]').click();
  await expectText(p,'.card h2','Model IDs differ');
  await shoot(p,'.card','dark');
  await p.locator('[data-key="close"]').click();
  await request(p,'absent','blob');await expectText(p,'.pill','Route unconfirmed');
  await request(p,'auto','','auto');await expectText(p,'.pill','Automatic selection');
  await request(p,'failed');await expectText(p,'.pill','Request failed');
  await request(p,'json');await expectText(p,'.pill','Model IDs differ');
  assert.equal(await p.locator('textarea').inputValue(),'untouched');
  const badge=await sw.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});return chrome.action.getBadgeText({tabId:tab.id});});
  assert.equal(badge,'!');
  console.log('MV3 • original streams, JSON, notices, history, themes, language, composer, badge');
  const popup=await context.newPage();watch(popup);
  await p.bringToFront();
  await popup.goto(extURL+'popup.html');
  await tick(popup,'.popup-settings');
  await shoot(popup,'.card','popup');
  await popup.locator('[data-key="show"]').click();
  await p.locator('.pill').waitFor({state:'hidden'});await popup.locator('[data-key="show"]').click();
  await tick(p,'.pill');await popup.close();
  await p.bringToFront();
  await p.evaluate(()=>history.pushState({},'', '/c/beta'));
  await expectText(p,'.pill','Page label only');
  await p.evaluate(()=>new Promise(resolve=>{
    window.ws=new WebSocket('wss://ws.chatgpt.com/fixture');
    window.frameCount=0;window.ws.onmessage=()=>window.frameCount++;window.ws.onopen=()=>resolve();
  }));
  await request(p,'handoff');await expectText(p,'.pill','Waiting for handoff');
  const frame=(topic,data)=>JSON.stringify([{topic_id:topic,payload:{payload:{encoded_item:enc(data)}}}]);
  sock.send(frame('other',{type:'server_ste_metadata',metadata:{resolved_model_slug:'gpt-6.1-terra'}}));
  sock.send(frame('sample_topic',{type:'server_ste_metadata',metadata:{resolved_model_slug:b}}));
  await expectText(p,'.pill','Live IDs differ');
  sock.send(frame('sample_topic',{type:'message_stream_complete'}));
  await expectText(p,'.pill','Model IDs differ');await p.locator('.pill').click();
  await expectText(p,'.transport','WS');assert.equal(await p.evaluate(()=>window.frameCount),3);
  await p.locator('[data-key="recent"]').click();assert.equal(await p.locator('.history-item').count(),1);
  await p.locator('[data-key="back"]').click();
  console.log('MV3 • popup controls, tab isolation, correlated WebSocket handoff');
  if(await p.locator('[data-key="detached"]').count()){
    const pipWait=context.waitForEvent('page',{timeout:3500}).catch(()=>null);
    await p.locator('[data-key="detached"]').click();
    const pi=await pipWait;
    if(pi){
      await expectText(pi,'.card h2','Model IDs differ');
      await request(p,'match');await expectText(pi,'.card h2','Model IDs match');
      await pi.close();console.log('MV3 • document picture-in-picture follows live requests');
    } else {
      console.log('No headless Picture-in-Picture window available.');
    }
  }
  await p.evaluate(()=>history.pushState({},'', '/c/alpha'));
  await expectText(p,'.pill','Model IDs differ');
  await p.setViewportSize({width:360,height:580});
  await p.locator('.pill').click();await tick(p,'.card');
  await p.locator('.evidence').click();
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const bounds=await p.locator('.card').boundingBox();
  assert.ok(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=360.5 && bounds.y+bounds.height<=580.5,JSON.stringify(bounds));
  await p.locator('[data-key="recent"]').click();await p.locator('.clear').click();
  assert.doesNotMatch(await p.locator('.card').innerText(),/PRIVATE/);
  const stored=await sw.evaluate(async()=>chrome.storage.local.get(null));
  assert.deepEqual(Object.keys(stored).sort(),['lang','show','theme']);
  assert.ok(seen.every(([,header])=>header==='untouched'));
  assert.equal(seen.filter(([kind])=>kind==='handoff').length,1);
  console.log('MV3 • responsive bounds and preferences-only local storage');
  assert.ok(seen.every(([, ,body])=>body===privateText));
  await p.setViewportSize({width:1180,height:840});
  await p.evaluate(()=>history.pushState({},'', '/c/identity'));
  await expectText(p,'.pill','Page label only');
  await p.locator('.pill').click();
  await p.locator('[data-key="settings"]').click();
  const ask=p.locator('[data-key="ask"]');
  assert.equal(await ask.getAttribute('aria-checked'),'false');
  await ask.click();await tick(p,'[data-key="ask"][aria-checked="true"]');
  await shoot(p,'.card','auto-ask');
  await p.locator('[data-key="close"]').click();
  await request(p,'self','request');
  await expectText(p,'.pill','Self-report differs');
  assert.equal(seen.at(-1)[2].split('End with a separate line').length,2);
  assert.equal(await p.locator('.notice').count(),0);
  assert.equal(await p.locator('textarea').inputValue(),'untouched');
  await p.locator('.pill').click();await tick(p,'.check-lab');
  const newPage=context.waitForEvent('page');
  await p.locator('.check-lab').click();
  const offline=await newPage;await tick(offline,'textarea');assert.equal(offline.url(),extURL+'lab.html');
  await offline.close();await p.bringToFront();
  await p.evaluate(()=>fetch('/backend-api/conversation/identity').then(r=>r.json()).then(x=>x.current_node));
  await expectText(p,'.card h2','Saved route differs');
  await expectText(p,'.claim','GPT‑6');
  await request(p,'paired','blob');await expectText(p,'.card h2','Model IDs match');
  await expectText(p,'.claim','Astra');await shoot(p,'.card','self-report');
  await p.locator('[data-key="recent"]').click();
  assert.equal(await p.locator('.history-item').count(),2);
  assert.equal(await p.locator('.metric strong').last().innerText(),'2 / 2');
  await shoot(p,'.card','history');
  await p.locator('[data-key="back"]').click();
  await request(p,'rendered');await expectText(p,'.card h2','Route unavailable');
  await p.evaluate(()=>{
    document.querySelector('main').insertAdjacentHTML('beforeend',
      '<div data-message-author-role="assistant" data-message-id="other"><div class="markdown"><p>SaysWho: GPT-5</p></div></div>'+
      '<div data-message-author-role="assistant" data-message-id="late-answer" data-message-model-slug="gpt-6.3-astra-wm"><div class="markdown"><p>PRIVATE</p><pre>SaysWho: GPT-4</pre></div></div>');
  });
  await p.locator('[data-key="evidence"]').click();await expectText(p,'.fields','data-message-model-slug');
  assert.doesNotMatch(await p.locator('.card').innerText(),/PRIVATE|GPT.4|GPT.5/);
  await p.evaluate(()=>{document.querySelector('[data-message-id="late-answer"] pre').outerHTML='<p><strong>SaysWho:</strong> GPT‑6</p>';});
  await expectText(p,'.card h2','Self-report differs');await expectText(p,'.route','GPT‑6');
  assert.equal(seen.filter(([k])=>k==='rendered').length,1);
  await p.locator('[data-key="settings"]').click();
  await ask.click();await tick(p,'[data-key="ask"][aria-checked="false"]');
  await request(p,'self');assert.equal(seen.at(-1)[2],privateText);
  assert.equal(seen.filter(([k])=>k==='self').length,2);
  assert.doesNotMatch(JSON.stringify(await sw.evaluate(()=>chrome.storage.local.get(null))),/PRIVATE|reply|input-|identity/);
  console.log('MV3 • opt-in, same-turn self-report, saved recovery, comparison counts, lab, opt-out');
  await p.goto('https://chatgpt.com/c/synced');await expectText(p,'.pill','Page label only');
  await p.evaluate(()=>fetch('/backend-api/conversation/synced').then(r=>r.json()).then(x=>x.current_node));
  await expectText(p,'.pill','Saved self-report');
  await p.locator('.pill').click();await expectText(p,'.route','GPT‑6');
  assert.doesNotMatch(await p.locator('.card').innerText(),/PRIVATE|Which model/);
  await request(p,'runtime');await expectText(p,'.route','Harmony');await expectText(p,'.route-key','Runtime');
  await request(p,'echo');await expectText(p,'.card h2','Reply label differs');
  await p.locator('[data-key="close"]').click();
  await request(p,'nested');await expectText(p,'.notice','GPT‑6');
  await p.locator('.pill').click();await expectText(p,'.card h2','Model IDs differ');
  await p.locator('[data-key="evidence"]').click();
  await expectText(p,'.fields','turn_analytics.server_ste_metadata.resolved_model_slug');
  assert.equal(seen.at(-1)[2],privateText);
  console.log('MV3 • synced questions, secondary labels behind echoes, nested turn summary');
  await p.close();
  const preview=await localPage('SaysWho-Preview.html',{width:1250,height:760});
  for(const [opt,text] of [['same','模型标识一致'],['auto','自动选择'],['self','自报型号不同'],['unconfirmed','路由未确认'],['conflict','字段互相矛盾'],['different','模型标识不同']]){
    await preview.locator('[data-option="'+opt+'"]').click();await expectText(preview,'.card h2',text);
  }
  for(const width of [320,360,390,768,900,1440]){
    await preview.setViewportSize({width,height:810});await noOverflow(preview);
    const box=await preview.locator('.card').boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=width+.5,JSON.stringify({width,box}));
  }
  await preview.setViewportSize({width:1260,height:760});
  await preview.screenshot({path:out+'/preview-zh.png',fullPage:true});
  await preview.getByRole('button',{name:'English'}).click();
  await preview.getByRole('button',{name:'Dark',exact:true}).click();
  await preview.screenshot({path:out+'/preview-en.png',fullPage:true});
  await preview.addScriptTag({content:await readFile(require.resolve('axe-core/axe.min.js'),'utf8')});
  const audit=await preview.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}})).violations.map(v=>[v.id,v.nodes.length]));
  console.log('Preview • six scenarios, six widths, WCAG findings',JSON.stringify(audit));
  assert.deepEqual(audit,[]);
  await preview.locator('[data-key="settings"]').click();
  assert.equal(await preview.locator('.options').evaluate(el=>el.getAnimations().length),0);
  await preview.emulateMedia({reducedMotion:'no-preference'});
  await preview.evaluate(()=>{
    const root=document.querySelector('.slot').shadowRoot;
    root.querySelector('[data-key="back"]').click();
    if(!root.querySelector('.report-content').getAnimations().length)throw new Error('No navigation animation');
    root.querySelector('[data-key="evidence"]').click();
    if(!root.querySelector('.fields').getAnimations().length)throw new Error('No evidence animation');
  });
  await preview.close();
  const langpage=await context.newPage();
  await langpage.goto(extURL+'lab.html');
  await tick(langpage,'textarea');
  await langpage.close();
  const lab=await localPage('SaysWho-Lab.html',{width:375,height:780},'dark');
  for(let k=0;k<3;k++) {
    const nums=Array.from({length:320},(_,i)=>1+((i*i*17+31*i+7*k+23)%355)).join(',');
    await lab.locator('textarea').fill(nums);
    await lab.locator('button.go').click();
  }
  await tick(lab,'.analysis');assert.equal(await lab.locator('.data-row').count(),4);
  await noOverflow(lab);
  await lab.screenshot({path:out+'/lab-results.png',fullPage:true});
  await lab.locator('.reset').click();await lab.locator('.reset').click();assert.equal(await lab.locator('textarea').inputValue(),'');
  await lab.close();
  assert.deepEqual(errors,[]);console.log('Lab • standalone file and extension page, three-sample inference, erase');
} finally {await context.close();}

const bare=await chromium.launch({channel:'chromium',headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
try{
  const p=await bare.newPage({locale:'en-US'});watch(p);
  await p.route('**/*',r=>r.request().method()==='POST'?r.fulfill({contentType:'text/event-stream',body:sample(b)}):r.fulfill({contentType:'text/html',body:fixtureHTML}));
  await p.addInitScript({path:'dist/SaysWho.user.js'});
  await p.goto('https://chatgpt.com/c/single');await request(p,'diff');await expectText(p,'.pill','Model IDs differ');
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).length),0);
  assert.deepEqual(errors,[]);console.log('Standalone userscript • page-world execution');
} finally {await bare.close();}
