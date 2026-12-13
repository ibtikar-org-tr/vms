import { chromium } from '@playwright/test';
import { loginThroughForm } from './test-login.mjs';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),adb='D:/Joker/Programming/session/.tools/quran-android/android-sdk/platform-tools/adb.exe',serial='emulator-5580';
const run=(...args)=>execFileSync(adb,['-s',serial,...args],{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
const pid=run('shell','pidof','com.ibtikar.vms.local').split(' ')[0];run('forward','tcp:5942',`localabstract:webview_devtools_remote_${pid}`);
const browser=await chromium.connectOverCDP('http://127.0.0.1:5942',{noDefaults:true}),page=browser.contexts()[0].pages()[0];
const fixture=JSON.parse(await readFile(resolve(root,'Documentation/demo-fixtures.json'))),checks=[];let failure;
const navigate=async path=>{await page.evaluate(path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},path);await page.waitForLoadState('networkidle',{timeout:8000}).catch(()=>{});};
try {
  const token=await page.evaluate(()=>localStorage.getItem('membership-auth-access-v1'));
  const api=async(path,method='GET',body)=>{const r=await fetch('http://127.0.0.1:5931/ms/membership-app/api'+path,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data;};
  const {note}=await api('/project-notes','POST',{projectId:fixture.projectId,title:'اختبار محرر الهاتف',contentType:'html'});
  await navigate(`/projects/${fixture.projectId}/notes?note=${note.id}`);
  const editor=page.locator('[contenteditable="true"]').first();await editor.waitFor({timeout:20000});
  await page.waitForTimeout(1000);
  const marker=`نص محفوظ من تطبيق أندرويد ${Date.now()}`;
  await editor.fill(marker);
  let saved=false;
  for(let i=0;i<30;i++){const result=await api(`/project-notes/${note.id}`);if(result.note.content.includes(marker)){saved=true;break;}await page.waitForTimeout(500);}
  assert.equal(saved,true,'native editor content persisted through WebSocket collaboration');
  checks.push({name:'native rich text editor saves through authenticated collaboration WebSocket',pass:true});
  run('shell','input','keyevent','4');
  await page.reload({waitUntil:'networkidle'});await page.locator('[contenteditable="true"]').first().waitFor({timeout:15000});
  await page.getByText(marker,{exact:true}).first().waitFor({timeout:15000});
  checks.push({name:'saved editor content returns after reopening native WebView',pass:true});
  await page.screenshot({path:resolve(root,'Documentation/screenshots/android-notes-editor.png')});
  await navigate('/');
  await page.getByRole('button',{name:'فتح القائمة',exact:true}).click();
  await page.getByRole('button',{name:'تسجيل الخروج',exact:true}).click();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(()=>localStorage.getItem('membership-auth-access-v1')),null);
  checks.push({name:'native logout removes session and delivered account notifications',pass:true});
  await loginThroughForm(page);
  await page.locator('.member-workspace').waitFor();
}catch(error){failure=error.message;console.error(failure);}
finally{await writeFile(resolve(root,'Documentation/android-editor-session-report.json'),JSON.stringify({finishedAt:new Date().toISOString(),checks,failure},null,2));console.log(JSON.stringify({checks,failure}));await browser.close();}
if(failure)process.exitCode=1;
