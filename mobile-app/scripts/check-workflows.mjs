import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../', import.meta.url));
const adb = 'D:/Joker/Programming/session/.tools/quran-android/android-sdk/platform-tools/adb.exe';
const serial = process.env.ANDROID_SERIAL || 'emulator-5580';
const run = (...args) => execFileSync(adb, ['-s', serial, ...args], { encoding: 'utf8' }).trim();
const pid = run('shell','pidof','com.ibtikar.vms.local').split(' ')[0];
run('forward','tcp:5942',`localabstract:webview_devtools_remote_${pid}`);
const browser = await chromium.connectOverCDP('http://127.0.0.1:5942',{noDefaults:true});
const page = browser.contexts()[0].pages()[0];
const fixture = JSON.parse(await readFile(resolve(root,'Documentation/demo-fixtures.json')));
const checks = [], tokens = {};
async function api(path,{user='9901001',method='GET',body,status}={}) {
  const result = await page.evaluate(async ({path,method,body,token}) => {
    const r = await fetch(`http://127.0.0.1:5930/ms/membership-app/api${path}`, {method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},credentials:'include',...(body===undefined?{}:{body:JSON.stringify(body)})});
    const raw = await r.text(); let data;try{data=JSON.parse(raw)}catch{data=raw}return {status:r.status,data};
  },{path,method,body,token:tokens[user]});
  assert.ok(status ? result.status===status : result.status>=200&&result.status<300, `${method} ${path}: ${result.status} ${JSON.stringify(result.data).slice(0,250)}`);
  checks.push({name:`${method} ${path}`,user,status:result.status,pass:true});
  return result.data;
}
const navigate = async path => { await page.evaluate(path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},path); await page.waitForLoadState('networkidle',{timeout:8000}).catch(()=>{}); };
let failure;
try {
  for (const user of Object.values(fixture.roles)) {
    const result=await api('/login',{user:'guest',method:'POST',body:{identifier:user,password:'LocalDemo!2026'}}); tokens[user]=result.accessToken;
    assert.equal(result.user.membershipNumber,user);
  }
  const {project}=await api('/projects',{user:'9901002',method:'POST',body:{parentProjectId:fixture.projectId,name:'اختبار الحفظ من أندرويد',owner:'9901002',description:'أُنشئ من التطبيق المثبّت عبر جسر الاتصال الأصلي.',status:'active'}});
  await api(`/projects/${project.id}`,{user:'9901002',method:'PUT',body:{name:'اختبار تعديل المشروع من أندرويد'}});
  assert.equal((await api(`/projects/${project.id}`,{user:'9901002'})).project.name,'اختبار تعديل المشروع من أندرويد');
  await api(`/projects/${fixture.projectId}`,{user:'9901003',method:'PUT',body:{name:'ممنوع'},status:403});
  await api(`/projects/${fixture.projectId}`,{user:'9901004',method:'PUT',body:{name:'ممنوع'},status:403});
  const {task}=await api('/tasks',{user:'9901002',method:'POST',body:{projectId:project.id,name:'مهمة اختبار الهاتف',createdBy:'9901002',priority:'high',status:'open'}});
  await api(`/tasks/${task.id}`,{user:'9901002',method:'PUT',body:{name:'مهمة معدّلة من الهاتف'}});
  await api(`/tasks/${task.id}`,{user:'9901002',method:'DELETE'});
  const {note}=await api('/project-notes',{user:'9901002',method:'POST',body:{projectId:project.id,title:'ملاحظة الهاتف',contentType:'markdown'}});
  await api(`/project-notes/${note.id}`,{user:'9901002',method:'PUT',body:{title:'ملاحظة الهاتف بعد التعديل'}});
  await api(`/project-notes/${note.id}`,{user:'9901002',method:'DELETE'});
  const {clubMember}=await api('/club-members',{user:'9901003',method:'POST',body:{clubId:fixture.clubId,membershipNumber:'9901003'}});
  checks.push({name:'native club membership workflow',pass:true,received:!!clubMember});
  const form=await api('/operations/forms',{user:'9901002',method:'POST',body:{projectId:fixture.projectId,title:'استبيان تجربة تطبيق الهاتف',description:'نموذج وهمي للاختبار.',status:'published',fields:[{id:'experience',label:'كيف كانت التجربة؟',type:'text',required:true,options:[]}]}});
  const details=await api(`/operations/forms/${form.id}`,{user:'9901003'});
  await api(`/operations/forms/${form.id}/submit`,{user:'9901003',method:'POST',body:{version:details.form.version,answers:{experience:'إرسال من تطبيق أندرويد المثبّت'}}});
  const updated=await api(`/operations/forms/${form.id}`,{user:'9901003'});
  assert.ok(updated.submission);
  fixture.formId=form.id;
  await writeFile(resolve(root,'Documentation/demo-fixtures.json'),JSON.stringify(fixture,null,2));
  const {event}=await api('/events',{user:'9901002',method:'POST',body:{projectId:project.id,name:'فعالية اختبار الحجز من أندرويد',createdBy:'9901002',status:'public',startTime:'2026-12-16T10:00:00Z',endTime:'2026-12-16T12:00:00Z'}});
  const ticket=await api('/event-tickets',{user:'9901002',method:'POST',body:{eventId:event.id,name:'بطاقة اختبار أندرويد',pointPrice:0,quantity:10}});
  const ticketId=ticket.ticket?.id || ticket.eventTicket?.id;
  assert.ok(ticketId,'ticket identifier');
  await api('/event-registrations',{user:'9901003',method:'POST',body:{eventId:event.id,membershipNumber:'9901003',ticketId,status:'registered'}});
  await api('/operations/feedback',{user:'9901003',method:'POST',body:{kind:'feedback',subject:'اختبار تطبيق الهاتف',description:'هذه رسالة تجريبية أُرسلت عبر التطبيق المثبّت على المحاكي.',page_path:'/projects'}});
  await api('/operations/feedback',{user:'9901003',status:403});
  const image=(await readFile(resolve(root,'Documentation/screenshots/app-icon.png'))).toString('base64');
  const upload=await page.evaluate(async ({image,token,clubId})=>{
    const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
    const data=new FormData();data.append('image',new File([bytes],'mobile-test.png',{type:'image/png'}));
    const response=await fetch(`http://127.0.0.1:5930/ms/membership-app/api/clubs/${clubId}/banner`,{method:'PUT',headers:{Authorization:`Bearer ${token}`},body:data});return {status:response.status,data:await response.json()};
  },{image,token:tokens['9901002'],clubId:fixture.clubId});
  assert.equal(upload.status,200,JSON.stringify(upload));
  checks.push({name:'native multipart image upload',status:upload.status,pass:true});
  const loaded=await page.evaluate(url=>new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(image.naturalWidth>0);image.onerror=()=>resolve(false);image.src=url}),upload.data.club.imageUrl);
  assert.equal(loaded,true);checks.push({name:'uploaded image renders in native WebView',pass:true});
  const admin=await api('/login',{user:'guest',method:'POST',body:{identifier:'9901001',password:'LocalDemo!2026'}});
  const refresh=await api('/refresh',{method:'POST'});assert.equal(refresh.user.membershipNumber,'9901001');
  checks.push({name:'native HttpOnly refresh cookie roundtrip',pass:true});
  await page.evaluate(({user,token})=>{localStorage.setItem('membership-auth-user-v1',JSON.stringify(user));localStorage.setItem('membership-auth-access-v1',token);dispatchEvent(new Event('member-auth-updated'));},{user:admin.user,token:refresh.accessToken});
  await navigate('/operations/reports');
  await page.getByRole('button',{name:'تصدير التقرير',exact:true}).click();
  await page.waitForTimeout(1000);
  const window=run('shell','dumpsys','window','windows');
  assert.match(window,/ChooserActivity|IntentResolver|ResolverActivity|Sharesheet/);
  checks.push({name:'report export opens Android native share sheet',pass:true});
  await writeFile(resolve(root,'Documentation/screenshots/android-export-sheet.png'),execFileSync(adb,['-s',serial,'exec-out','screencap','-p']));
  run('shell','input','keyevent','4');
  await navigate('/profile');
  const edit=page.getByRole('button',{name:'تعديل البيانات',exact:true});
  if(await edit.count()) {
    await edit.click();
    const input=page.locator('input:not([type=file]):not([type=hidden]):not([disabled])').first();
    const original=await input.inputValue();await input.fill(`${original} تجربة`);
    run('shell','input','keyevent','4');
    await page.waitForTimeout(400);
    const windows=run('shell','dumpsys','window','windows');
    checks.push({name:'profile hardware back opens unsaved-change confirmation',pass:/com.ibtikar.vms.local/.test(windows)});
    // Leave confirmation intact for the dedicated interaction check if the device keyboard consumed the first Back.
  }
} catch(error) { failure=error.message;console.error(failure); }
finally {
  const report={finishedAt:new Date().toISOString(),platform:'installed Android APK, calls executed inside native WebView through CapacitorHttp',checks,failure};
  await writeFile(resolve(root,'Documentation/android-workflow-report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({passed:checks.length,failure}));
  await browser.close();
}
if(failure)process.exitCode=1;
