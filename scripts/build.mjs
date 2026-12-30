import {build} from 'esbuild';
import sharp from 'sharp';
import {mkdir,readFile,writeFile,copyFile,cp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const text=f=>readFile(f,'utf8');
const root='dist/extension';
const version=JSON.parse(await text('package.json')).version;
const manifest=JSON.parse(await text('public/manifest.json'));
if(manifest.version!==version)throw new Error('Extension version drift');
await mkdir(root+'/icons',{recursive:true});
await cp('public',root,{recursive:true});
const common={bundle:true,format:'iife',platform:'browser',target:['chrome116','firefox120','safari17'],
  loader:{'.svg':'text','.css':'text','':'text'}, charset:'utf8',legalComments:'inline',logLevel:'warning'};
const bundle=async path=>(await build({...common,entryPoints:[path],write:false})).outputFiles[0].text;

const pngs=await Promise.all([16,32,48,64,128,256].map(async size=>{
  const png=await sharp('art/icon.svg',{density:160}).resize(size,size).png().toBuffer();
  if (size!==64 && size!==256)await writeFile(root+'/icons/'+size+'.png',png);
  return {size,png};
}));
const ico=Buffer.alloc(6+16*pngs.length);ico[2]=1;ico[4]=pngs.length;
let offset=ico.length;
pngs.forEach(({size,png},i)=>{
  const p=6+i*16;ico[p]=ico[p+1]=size%256;ico[p+4]=1;ico[p+6]=32;
  ico.writeUInt32LE(png.byteLength,p+8);ico.writeUInt32LE(offset,p+12);offset+=png.byteLength;
});
await writeFile('art/sayswho.ico',Buffer.concat([ico,...pngs.map(e=>e.png)]));
const f='vendor/modeltrace/';
for(const [file,hash] of Object.entries({
  'LICENSE':'ce5be481b5259e4df7a182d6df0b2f21661f21a6',
  'challenge-browser.js':'d6efe820dd6d1dca62019e815c47b83badebb76e',
  'fingerprint-core.js':'325ed3b8a483df922c7ae7d028f69bdb1a9fc6db',
  'unified_bank.json':'895838cab3a7ff64a443e1cb40c891abe3f9a4d9'
})){
  const src=await readFile(f+file);
  const id=createHash('sha1').update('blob '+src.byteLength+'\0').update(src).digest('hex');
  if(id!==hash)throw new Error('Unexpected upstream file: '+file);
}
await copyFile(f+'LICENSE',root+'/ModelTrace-LICENSE.txt');
for(const entry of ['isolated','main','worker','popup']) {
  await build({...common,entryPoints:['src/'+entry+'.js'],outfile:root+'/'+entry+'.js'});
}
const userHeader=`// ==UserScript==
// @name         SaysWho — Model Monitor for ChatGPT
// @namespace    sayswho.local
// @version      ${version}
// @description  Compare ChatGPT route fields and optional model self-reports on the current page.
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @grant        none
// @run-at       document-start
// @noframes
// @inject-into  page
// @sandbox      raw
// @license      MIT
// ==/UserScript==
`;
await writeFile('dist/SaysWho.user.js',userHeader+await bundle('src/userscript.js'));
for(const kind of ['lab','preview']) {
  const [html,css,js]=await Promise.all([text('src/'+kind+'.html'),text('src/'+kind+'.css'),bundle('src/'+kind+'.js')]);
  const inline=html.replace('<!--style-->',()=>'<style>'+css+'</style>');
  if(kind==='lab'){
    await writeFile(root+'/lab.html',inline.replace('<!--script-->','<script src="lab.js"></script>'));
    await writeFile(root+'/lab.js',js);
  }
  const single=inline.replace('<!--script-->',()=>'<script>'+js.replaceAll(/<\/script/gi,'<\\/script')+'</script>');
  await writeFile(kind==='lab'?'dist/SaysWho-Lab.html':'dist/SaysWho-Preview.html',single);
}
console.log('Built extension, userscript, offline lab and preview');
