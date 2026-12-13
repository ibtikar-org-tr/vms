import { chromium } from '@playwright/test';
import { loginThroughForm } from './test-login.mjs';
import { execFileSync } from 'node:child_process';
import { readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const adb='D:/Joker/Programming/session/.tools/quran-android/android-sdk/platform-tools/adb.exe',serial='emulator-5580';
const run=(...args)=>execFileSync(adb,['-s',serial,...args],{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
const pid=run('shell','pidof','com.ibtikar.vms.local').split(' ')[0];run('forward','tcp:5942',`localabstract:webview_devtools_remote_${pid}`);
const browser=await chromium.connectOverCDP('http://127.0.0.1:5942',{noDefaults:true});const page=browser.contexts()[0].pages()[0];
const fixture=JSON.parse(await readFile(resolve(root,'Documentation/demo-fixtures.json'))),checks=[];let failure;
const navigate=async path=>{await page.evaluate(path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},path);await page.waitForLoadState('networkidle',{timeout:8000}).catch(()=>{});};
const api=async(path,{user='9901001',method='GET',body,token}={})=>{
  if(!token){const r=await fetch('http://127.0.0.1:5931/ms/membership-app/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier:user,password:'LocalDemo!2026'})});const data=await r.json();assert.ok(r.ok);token=data.accessToken;}
  const r=await fetch(`http://127.0.0.1:5931/ms/membership-app/api${path}`,{method,headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data;
};
const notificationDump=()=>run('shell','dumpsys','notification','--noredact');
async function waitNotice(text) {for(let i=0;i<24;i++){const dump=notificationDump();if(dump.includes(text))return dump;await page.waitForTimeout(500);}throw new Error(`No native notification: ${text}`);}
try {
  await navigate('/settings');
  const enable=page.getByRole('button',{name:'تفعيل إشعارات الهاتف',exact:true});
  if(await enable.count()) {
    await enable.click();await page.waitForTimeout(400);
    run('shell','uiautomator','dump','/sdcard/ibtikar-permissions.xml');
    const xml=run('shell','cat','/sdcard/ibtikar-permissions.xml');
    const match=xml.match(/<node[^>]*resource-id="com.android.permissioncontroller:id\/permission_allow_button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    assert.ok(match,'Android notification permission prompt');
    run('shell','input','tap',String(Math.floor((+match[1]+ +match[3])/2)),String(Math.floor((+match[2]+ +match[4])/2)));
    checks.push({name:'Android system notification permission requested and granted',pass:true});
  }
  await page.getByRole('button',{name:'تجربة إشعار بالصوت',exact:true}).waitFor();
  await page.getByRole('button',{name:'تجربة إشعار بالصوت',exact:true}).click();
  run('shell','input','keyevent','3');
  const dump=await waitNotice('إشعار ابتكار التجريبي');
  assert.match(dump,/ibtikar-messages-v1/);assert.match(dump,/ibtikar_message/);
  const channel=dump.split('\n').find(line=>line.includes("mId='ibtikar-messages-v1'"));
  assert.ok(channel&&/mImportance=5/.test(channel)&&/mVibrationEnabled=true/.test(channel),channel);
  checks.push({name:'system notification delivered while app is backgrounded',pass:true});
  checks.push({name:'high-importance channel has bundled sound and vibration',pass:true});
  run('shell','cmd','statusbar','expand-notifications');await page.waitForTimeout(300);
  await writeFile(resolve(root,'Documentation/screenshots/android-system-notification.png'),execFileSync(adb,['-s',serial,'exec-out','screencap','-p'],{maxBuffer:16*1024*1024}));
  run('shell','cmd','statusbar','collapse');run('shell','am','start','-n','com.ibtikar.vms.local/.MainActivity');
  // Business event -> manager inbox -> real OS notification, without any synthetic UI banner.
  await loginThroughForm(page,'9901002');await page.waitForTimeout(1200);
  const managerTitle=`فرصة اختبار إشعار المدير ${Date.now().toString(36)}`;
  const {position}=await api('/positions',{user:'9901002',method:'POST',body:{projectId:fixture.projectId,name:managerTitle,createdBy:'9901002',status:'open',seats:10,dates:['2026-12-20']}});
  await api(`/positions/${position.id}/applications`,{user:'9901005',method:'POST',body:{motivationLetter:'اختبار إشعار الهاتف من إجراء فعلي.'}});
  await waitNotice(managerTitle);checks.push({name:'real volunteering application produces manager OS notification through sound channel',pass:true});
  await loginThroughForm(page,'9901003');await page.waitForTimeout(1200);
  const volunteerTitle=`مهمة اختبار إشعار المتطوع ${Date.now().toString(36)}`;
  await api('/tasks',{user:'9901002',method:'POST',body:{projectId:fixture.projectId,name:volunteerTitle,createdBy:'9901002',assignedTo:'9901003',status:'open',priority:'medium'}});
  await waitNotice(volunteerTitle);checks.push({name:'real task assignment produces volunteer OS notification through sound channel',pass:true});
  run('shell','cmd','statusbar','expand-notifications');await page.waitForTimeout(300);
  run('shell','uiautomator','dump','/sdcard/ibtikar-notification-tap.xml');
  const notificationUi=run('shell','cat','/sdcard/ibtikar-notification-tap.xml');
  const noticeNode=notificationUi.match(/<node[^>]*text="أُسندت إليك مهمة جديدة"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  assert.ok(noticeNode,'volunteer notification visible in Android notification shade');
  run('shell','input','tap',String(Math.floor((+noticeNode[1]+ +noticeNode[3])/2)),String(Math.floor((+noticeNode[2]+ +noticeNode[4])/2)));
  await page.waitForURL(`**/projects/${fixture.projectId}`,{timeout:12000});
  checks.push({name:'tapping real OS notification opens the relevant project',pass:true});
  await loginThroughForm(page);
}catch(error){failure=error.message;console.error(failure);}
finally{await writeFile(resolve(root,'Documentation/android-notification-report.json'),JSON.stringify({finishedAt:new Date().toISOString(),checks,failure,cloudPushTested:false,limitation:'FCM and APNs credentials have not been supplied. A scheduled background test is not evidence of remote push delivery to a closed app.'},null,2));console.log(JSON.stringify({checks,failure}));await browser.close();}
if(failure)process.exitCode=1;
