import {chromium} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const session=JSON.parse(await readFile('artifacts/remote-session.json','utf8'));
const origin=session.origin,api=`${origin}/ms/membership-app/api`,checks=[];
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||'C:/Users/CarLos/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[];let failure;
try{
  const health=await context.request.get(`${api}/health`);assert.equal((await health.json()).status,'healthy');checks.push({name:'public HTTPS reaches local synthetic backend',pass:true});
  for(const [role,identifier]of [['member','9901003'],['manager','9901002'],['owner','9901001']]){
    const login=await context.request.post(`${api}/login`,{data:{identifier,password:'LocalDemo!2026'}});
    assert.equal(login.status(),200,`${role} login`);const auth=await login.json();assert.ok(auth.accessToken);
    const projects=await context.request.get(`${api}/projects`,{headers:{Authorization:`Bearer ${auth.accessToken}`}});assert.equal(projects.status(),200);
    const refresh=await context.request.post(`${api}/refresh`);assert.equal(refresh.status(),200,`${role} HTTPS refresh cookie`);
    checks.push({name:`${role} login, project data and refresh over internet`,pass:true});
  }
  assert.equal((await context.request.get(`${api}/internal/hidden`)).status(),403);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${origin}/login`,{waitUntil:'networkidle'});
  await page.locator('#ibtikar-launch-overlay').waitFor({state:'detached'});
  assert.equal(await page.getByRole('button',{name:'حسابات التجربة',exact:true}).count(),0);
  assert.equal(await page.locator('.mobile-demo-bar,.mobile-demo-sheet').count(),0);
  await page.locator('input[name=identifier]').fill('9901001');
  await page.locator('input[name=password]').fill('LocalDemo!2026');
  await page.locator('form button[type=submit]').click();
  await page.locator('.member-workspace').waitFor();
  assert.equal(await page.locator('.mobile-bottom-tabs').count(),0);
  await page.waitForFunction(()=>!document.querySelector('.mobile-connection'));
  await page.getByRole('button',{name:'فتح القائمة',exact:true}).click();
  await page.getByRole('link',{name:'المشاريع',exact:true}).last().click();
  await page.locator('h1,h2').first().waitFor();
  const fixture=JSON.parse(await readFile('Documentation/demo-fixtures.json','utf8'));
  const websocket=await page.evaluate(async({origin,api,projectId})=>{
    const login=await (await fetch(`${api}/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'9901001',password:'LocalDemo!2026'})})).json();
    return await new Promise(resolve=>{
      const socket=new WebSocket(`${origin.replace('https:','wss:')}/ms/membership-app/api/projects/${projectId}/notes/ws?token=${encodeURIComponent(login.accessToken)}`);
      const timer=setTimeout(()=>{socket.close();resolve(false);},12000);
      socket.onopen=()=>{clearTimeout(timer);socket.close();resolve(true);};socket.onerror=()=>{clearTimeout(timer);resolve(false);};
    });
  },{origin,api,projectId:fixture.projectId});
  assert.equal(websocket,true,'live project notes WebSocket must connect across the tunnel');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false);
  await page.screenshot({path:'Documentation/screenshots/remote-demo.png'});
  checks.push({name:'public mobile UI login, projects and live-notes WebSocket',pass:true});
  const apk=await context.request.get(session.downloadUrl,{timeout:60000});assert.equal(apk.status(),200);
  const downloadedHash=createHash('sha256').update(await apk.body()).digest('hex');
  const localHash=createHash('sha256').update(await readFile(session.apkPath)).digest('hex');assert.equal(downloadedHash,localHash);
  assert.match(apk.headers()['cache-control'],/no-store/);
  checks.push({name:'public APK download exactly matches the new remote build',sha256:downloadedHash,pass:true});
  assert.equal(errors.length,0,errors.join('\n'));
}catch(error){failure=error.message;console.error(failure);}
finally{
  await writeFile('Documentation/remote-runtime-report.json',JSON.stringify({checkedAt:new Date().toISOString(),origin,downloadUrl:session.downloadUrl,versionCode:session.versionCode,checks,errors,failure,physicalPhoneTested:false},null,2));
  await browser.close();console.log(JSON.stringify({checks:checks.length,errors,failure}));
}
if(failure)process.exitCode=1;
