import { webkit, devices } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),webRoot=resolve(root,'www');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  try{
    let file=resolve(webRoot,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if(file!==webRoot&&!file.startsWith(webRoot+sep)){res.writeHead(403).end();return;}
    try{if(!(await stat(file)).isFile())file=resolve(webRoot,'index.html');}catch{file=resolve(webRoot,'index.html');}
    res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');res.end(await readFile(file));
  }catch{res.writeHead(500).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await webkit.launch({headless:true});
const context=await browser.newContext({...devices['iPhone 13']});
await context.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{document.documentElement.dataset.nativePlatform='ios';}));
const build=JSON.parse(await readFile(resolve(webRoot,'mobile-build.json'),'utf8'));
await context.route(`${build.apiOrigin}/**`,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PUT,DELETE,PATCH,OPTIONS'}});return;}
  const target=new URL(route.request().url());
  const response=await route.fetch({url:`http://127.0.0.1:5930${target.pathname}${target.search}`});await route.fulfill({response,headers:{...response.headers(),'access-control-allow-origin':origin,'access-control-allow-credentials':'true'}});
});
const page=await context.newPage(),errors=[],pages=[];
page.on('pageerror',error=>errors.push(error.message));
const fixture=JSON.parse(await readFile(resolve(root,'Documentation/demo-fixtures.json')));
const report={startedAt:new Date().toISOString(),engine:'Playwright WebKit on Windows; not an iOS Simulator',nativeIosBuilt:false,pages,errors};
await mkdir(resolve(root,'Documentation/screenshots'),{recursive:true});
try{
  await page.goto(`${origin}/login`,{waitUntil:'networkidle'});
  await page.locator('#ibtikar-launch-overlay').waitFor({state:'detached'});
  await page.locator('input[name=identifier]').fill('9901001');await page.locator('input[name=password]').fill('LocalDemo!2026');await page.locator('form button[type=submit]').click();await page.locator('.member-workspace').waitFor({timeout:15000});
  const paths=['/','/agenda','/projects',`/projects/${fixture.projectId}`,...['sub-projects','events','clubs','positions','notes'].map(s=>`/projects/${fixture.projectId}/${s}`),'/volunteering','/events',`/event/${fixture.eventId}`,`/event/${fixture.eventId}/edit`,`/event/${fixture.eventId}/admin`,'/clubs',`/clubs/${fixture.clubId}`,`/clubs/${fixture.clubId}/edit`,`/positions/${fixture.positionId}/edit`,'/community','/members/9901003','/profile','/settings','/integrations',...['requests','notifications','hours','attendance','feedback','forms','search','reports','admin'].map(s=>`/operations/${s}`),'/operations/forms/new'];
  const selected=process.env.IOS_TEST_PATHS?paths.filter(p=>process.env.IOS_TEST_PATHS.split(',').includes(p)):paths;
  for(const path of selected){
    await page.evaluate(path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},path);
    await page.waitForTimeout(100);
    await page.waitForLoadState('networkidle',{timeout:12000}).catch(()=>{});
    const snapshot=await page.waitForFunction(()=>{
      const heading=document.querySelector('h1,h2')?.textContent?.trim();
      return heading?{heading,text:document.body.innerText,width:document.documentElement.scrollWidth,viewport:innerWidth}:false;
    });
    const data=await snapshot.jsonValue();
    const pass=!!data.heading&&!/Unexpected Application Error|حدث خطأ غير متوقع/.test(data.text)&&data.width<=data.viewport+3;
    const row={path,heading:data.heading,pass,width:data.width,viewport:data.viewport};
    if(!pass){
      row.overflowElements=await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).filter(e=>{const r=e.getBoundingClientRect();return r.width>innerWidth+3&&getComputedStyle(e).visibility!=='hidden';}).slice(-8).map(e=>({tag:e.tagName,classes:e.className,width:e.getBoundingClientRect().width})));
      await page.screenshot({path:resolve(root,`Documentation/screenshots/ios-webkit-failure-${pages.length}.png`)});
    }
    pages.push(row);
  }
  await page.evaluate(()=>{history.pushState({},'','/');dispatchEvent(new PopStateEvent('popstate'));});await page.waitForLoadState('networkidle');
  for(const viewport of [{width:375,height:667},{width:430,height:932},{width:768,height:1024}]){
    await page.setViewportSize(viewport);await page.waitForTimeout(150);
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3))throw new Error(`Horizontal overflow at ${viewport.width}`);
  }
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:resolve(root,'Documentation/screenshots/ios-webkit-preview.png')});
}catch(error){report.failure=error.message;console.error(error.message);}
finally{report.finishedAt=new Date().toISOString();await writeFile(resolve(root,'Documentation/ios-webkit-report.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(resolve=>server.close(resolve));}
console.log(JSON.stringify({tested:pages.length,passed:pages.filter(p=>p.pass).length,errors,failure:report.failure}));
if(report.failure||errors.length||pages.some(p=>!p.pass))process.exitCode=1;
