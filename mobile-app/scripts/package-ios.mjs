import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { zipSync } from 'fflate';
import { validateIos } from './validate-ios.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),repo=resolve(root,'..');
await validateIos(root);
try {
  const report=JSON.parse(await readFile(resolve(root,'Documentation/ios-webkit-report.json'),'utf8'));
  if(report.failure||report.errors.length||report.pages.some(p=>!p.pass))throw new Error('Resolve the failed WebKit check before packaging.');
}catch(error){if(error.code!=='ENOENT')throw error;}
const entries={},manifest=[];
async function add(path,name){
  const data=new Uint8Array(await readFile(path));
  const executable=/\.(sh|command)$/.test(name);
  entries[`ibtikar-ios-build-kit/${name}`]=[data,{level:6,os:3,attrs:((executable?0o100755:0o100644)<<16)>>>0}];
  manifest.push({path:name,sha256:createHash('sha256').update(data).digest('hex')});
}
async function tree(path,prefix){
  for(const entry of await readdir(path,{withFileTypes:true})){
    if(['node_modules','build','DerivedData','Pods','xcuserdata','.git'].includes(entry.name)||entry.name.startsWith('.env')||/\.(p8|p12|mobileprovision|xcuserstate)$/.test(entry.name))continue;
    if(prefix.startsWith('mobile-app/ios/')&&entry.name==='public')continue;
    if(prefix==='mobile-app/Documentation/screenshots'&&!entry.name.startsWith('ios-'))continue;
    if(entry.name.includes('-failure-'))continue;
    const absolute=resolve(path,entry.name),name=`${prefix}/${entry.name}`;
    if(entry.isDirectory())await tree(absolute,name);else if(entry.isFile())await add(absolute,name);
  }
}
for(const folder of ['ios','src','scripts','www','Documentation'])await tree(resolve(root,folder),`mobile-app/${folder}`);
for(const file of ['package.json','package-lock.json','capacitor.config.json','vite.config.mjs','tsconfig.json','README.md','Build-iPhone.command'])await add(resolve(root,file),`mobile-app/${file}`);
for(const file of ['environment.test.mjs','ios.test.mjs'])await add(resolve(root,'tests',file),`mobile-app/tests/${file}`);
await add(resolve(repo,'.github/workflows/ios-simulator.yml'),'.github/workflows/ios-simulator.yml');
for(const folder of ['src','public'])await tree(resolve(repo,'frontend',folder),`frontend/${folder}`);
for(const entry of await readdir(resolve(repo,'frontend'),{withFileTypes:true}))if(entry.isFile()&&['.json','.ts','.js','.html'].includes(extname(entry.name))&&!entry.name.startsWith('.env'))await add(resolve(repo,'frontend',entry.name),`frontend/${entry.name}`);
const launcher='#!/bin/bash\ncd "$(dirname "$0")/mobile-app"\nbash Build-iPhone.command\n';
entries['ibtikar-ios-build-kit/Build-iPhone.command']=[new TextEncoder().encode(launcher),{os:3,attrs:(0o100755<<16)>>>0}];
entries['ibtikar-ios-build-kit/BUILD-MANIFEST.json']=new TextEncoder().encode(JSON.stringify({createdAt:new Date().toISOString(),kind:'source-and-build-kit',nativeAppCompiled:false,files:manifest},null,2));
await mkdir(resolve(root,'artifacts'),{recursive:true});
const archive=zipSync(entries),output=resolve(root,'artifacts/ibtikar-ios-build-kit.zip');await writeFile(output,archive);
await writeFile(`${output}.sha256`,createHash('sha256').update(archive).digest('hex')+'  ibtikar-ios-build-kit.zip\n');
console.log(JSON.stringify({output,bytes:archive.length,files:manifest.length,nativeAppCompiled:false}));
