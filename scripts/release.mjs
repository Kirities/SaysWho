import {readFile,writeFile,copyFile,readdir,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import JSZip from 'jszip';
import assert from 'node:assert/strict';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const version=JSON.parse(await readFile('package.json','utf8')).version;
const prefix='SaysWho-'+version;
const root='release/';
await mkdir(root,{recursive:true});
const output=[];
const ignored=new Set(['.git','node_modules','dist','release','test-results','bin','obj','.cache','.DS_Store']);
async function tree(dir, target='', map=new Map()){
  for(const ent of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
    if(ignored.has(ent.name)||ent.isSymbolicLink())continue;
    const path=dir+'/'+ent.name, to=target+ent.name;
    if(ent.isDirectory())await tree(path,to+'/',map);
    else if(ent.isFile())map.set(to,path);
  }
  return map;
}
function subset(files,prefix='',dest=new Map()){
  for(const [key,value] of files)dest.set(prefix+key,value);
  return dest;
}
async function zip(name,files) {
  const z=new JSZip();
  for(const [target,f] of files) {
    assert(!target.includes('..')&&!target.startsWith('/'));
    z.file(target,await readFile(f),{date:new Date('2026-12-29T00:00:00Z'),createFolders:false});
  }
  const data=await z.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:8},platform:'DOS'});
  await writeFile(root+name,data);
  const verify=await JSZip.loadAsync(await readFile(root+name),{checkCRC32:true});
  for(const [target,file] of files) {
    const original=await readFile(file);
    assert((await verify.file(target).async('nodebuffer')).equals(original),target);
  }
  output.push(name);
  console.log(name,files.size+' files',Math.round(data.byteLength/1024)+' KiB');
}
const browser=await tree('dist/extension');
const legal=new Map([['LICENSE.txt','LICENSE'],['PRIVACY.md','PRIVACY.md'],['ModelTrace-LICENSE.txt','vendor/modeltrace/LICENSE']]);
subset(legal,'',browser);
const base='windows/bin/Release/net48/';
const windows=new Map([...legal,['SaysWho.exe',base+'SaysWho.exe'],['SaysWho.exe.config',base+'SaysWho.exe.config'],['SaysWho-Lab.html','dist/SaysWho-Lab.html']]);
const manifest=JSON.parse(await readFile(browser.get('manifest.json'),'utf8'));
assert.equal(manifest.version,version);
for (const name of [manifest.action.default_popup,manifest.background.service_worker,...manifest.content_scripts.flatMap(c=>c.js),...Object.values(manifest.icons)])assert(browser.has(name),name);
assert.equal((await readFile(windows.get('SaysWho.exe'))).slice(0,2).toString(),'MZ');
await zip('SaysWho-Browser-'+version+'.zip',browser);
await zip('SaysWho-Windows-'+version+'.zip',windows);
const all=new Map([['START-HERE.html','scripts/start.html'],['SaysWho-Preview.html','dist/SaysWho-Preview.html'],
  ['SaysWho.user.js','dist/SaysWho.user.js'],['README.md','README.md'],['README.zh-CN.md','README.zh-CN.md'],
  ['PRIVACY.md','PRIVACY.md'],['LICENSE','LICENSE'],['THIRD_PARTY_NOTICES.md','THIRD_PARTY_NOTICES.md'],
  ['CONTRIBUTING.md','CONTRIBUTING.md'],['vendor/modeltrace/LICENSE','vendor/modeltrace/LICENSE']]);
subset(await tree('docs'),'docs/',all);
subset(browser,'Browser/',all);subset(windows,'Windows/',all);
await zip(prefix+'-All.zip',subset(all,prefix+'/'));
const src=new Map();
for(const dir of ['art','docs','public','scripts','src','tests','vendor','windows'])await tree(dir,dir+'/',src);
for(const f of ['LICENSE','.gitattributes','.gitignore','package.json','package-lock.json','README.md','README.zh-CN.md','CONTRIBUTING.md','PRIVACY.md','CHANGELOG.md','THIRD_PARTY_NOTICES.md'])src.set(f,f);
await zip('SaysWho-Source-'+version+'.zip',subset(src,'SaysWho/'));
for(const f of ['SaysWho-Preview.html','SaysWho-Lab.html','SaysWho.user.js']) {await copyFile('dist/'+f,root+f);output.push(f);}
const sums=[];
for(const f of output.sort())sums.push(createHash('sha256').update(await readFile(root+f)).digest('hex')+'  '+f);
await writeFile(root+'SHA256SUMS.txt',sums.join('\n')+'\n');
console.log('Verified archive contents. Wrote '+output.length+' checksums.');
