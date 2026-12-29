import {chromium} from 'playwright';
import path from 'node:path';
import {mkdir} from 'node:fs/promises';
const folder=path.resolve('test-results');
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,channel:'chromium'});
try{
for(const [type,locale,width,height,colorScheme] of [['Preview','zh-CN',1260,760,'light'],['Preview','en-US',1180,700,'dark'],['Lab','zh-CN',1000,962,'light'],['Lab','en-US',390,844,'dark'],['Preview','zh-CN',390,844,'light']]){
  const p=await browser.newPage({locale,viewport:{width,height},colorScheme,reducedMotion:'reduce'});p.on('pageerror',e=>console.log('ERR',e));p.on('console',m=>{if(m.type()==='error')console.log('ERROR',m.text().slice(0,300))});
  await p.route('**/*', r=>r.fulfill({path:'dist/SaysWho-'+type+'.html',contentType:'text/html'}));
  await p.goto('https://sayswho.test/');console.log(await p.title(),await p.locator('body').innerText().then(s=>s.slice(0,100)));
  await p.screenshot({path:folder+'/'+type+width+'.png',fullPage:true});
  await p.close();
}
} finally {await browser.close()}
