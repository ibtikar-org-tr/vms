import {chromium} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const adb='D:/Joker/Programming/session/.tools/quran-android/android-sdk/platform-tools/adb.exe';
const serial=process.env.ANDROID_SERIAL||'emulator-5580';
const run=(...args)=>execFileSync(adb,['-s',serial,...args],{encoding:'utf8'}).trim();
run('forward','tcp:5942',`localabstract:webview_devtools_remote_${run('shell','pidof','com.ibtikar.vms.local')}`);
const browser=await chromium.connectOverCDP('http://127.0.0.1:5942',{noDefaults:true});
const page=browser.contexts()[0].pages()[0];page.setDefaultTimeout(15000);
const checks=[];let failure;
const snapshot=()=>page.evaluate(()=>{
  const rect=document.activeElement?.getBoundingClientRect();
  return {height:innerHeight,visualHeight:visualViewport?.height||innerHeight,top:visualViewport?.offsetTop||0,field:rect?.toJSON(),keyboardOpen:document.documentElement.dataset.keyboardOpen,tabs:!!document.querySelector('.mobile-bottom-tabs')};
});
const hide=async()=>{
  await page.evaluate(async()=>{await window.Capacitor.Plugins.Keyboard.hide();});
  await page.waitForFunction(()=>document.documentElement.dataset.keyboardOpen!=='true');
  await page.waitForTimeout(300);
};
async function focusAndCheck(field,name,screenshot){
  await hide();
  const before=await snapshot();
  await field.click();
  await page.waitForFunction(()=>document.documentElement.dataset.keyboardOpen==='true');
  let previous,stable=0;
  for(let attempt=0;attempt<40;attempt++){
    const current=await snapshot();
    const visible=current.visualHeight<before.visualHeight-100 && current.field.top>=current.top-2 && current.field.bottom<=current.top+current.visualHeight-4;
    const settled=previous && Math.abs(current.visualHeight-previous.visualHeight)<1 && Math.abs(current.field.top-previous.field.top)<1;
    stable=visible&&settled?stable+1:0;
    if(stable>=3)break;
    previous=current;await page.waitForTimeout(100);
  }
  const after=await snapshot();
  const ime=run('shell','dumpsys','input_method');
  assert.match(ime,/mInputShown=true|mIsInputViewShown=true|isInputViewShown=true/,'real Android keyboard must be open');
  assert.ok(after.visualHeight>before.visualHeight*0.45,'viewport must not shrink twice');
  assert.ok(after.visualHeight<before.visualHeight-100,'WebView must clear the actual keyboard');
  assert.ok(after.field.top>=after.top-2,`${name}: field is clipped at the top`);
  assert.ok(after.field.bottom<=after.top+after.visualHeight-4,`${name}: field is hidden behind keyboard`);
  assert.equal(after.tabs,false,'bottom navigation must stay absent while typing');
  if(screenshot)await writeFile(`Documentation/screenshots/${screenshot}`,execFileSync(adb,['-s',serial,'exec-out','screencap','-p']));
  checks.push({name,before,after,pass:true});
  await hide();const restored=await snapshot();
  assert.ok(Math.abs(restored.visualHeight-before.visualHeight)<4,'viewport must restore when keyboard closes');
  assert.equal(restored.tabs,false,'bottom navigation must stay absent after typing');
}
const navigate=async path=>{
  await page.evaluate(path=>{document.activeElement?.blur();history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},path);
  await page.waitForTimeout(300);await page.waitForLoadState('networkidle',{timeout:10000}).catch(()=>{});
};
try{
  await hide();
  const close=page.locator('.ibtikar-chat-panel button[aria-label="إغلاق المحادثة"]');if(await close.count())await close.click();
  await navigate('/');
  await page.getByRole('button',{name:'هل تحتاج إلى مساعدة؟ افتح مساعد إبتكار',exact:true}).click();
  // Opening the panel may focus without a user IME gesture, so settle then reopen explicitly.
  await hide();
  const chat=page.locator('.ibtikar-chat-panel textarea');
  await focusAndCheck(chat,'chat composer above actual Android keyboard','android-keyboard-chat.png');
  await chat.fill('مسودة تجربة لوحة المفاتيح');await hide();
  assert.equal(await chat.inputValue(),'مسودة تجربة لوحة المفاتيح');
  checks.push({name:'draft survives keyboard dismissal',pass:true});
  await close.click();
  await navigate('/profile');
  const edit=page.getByRole('button',{name:'تعديل الملف',exact:true});if(await edit.count())await edit.click();
  const fields=page.locator('input:not([type=file]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([disabled]):not([readonly]),textarea:not([disabled]):not([readonly])');
  await fields.first().waitFor();
  await focusAndCheck(fields.first(),'profile first field');
  await focusAndCheck(fields.last(),'profile lower field scrolls above keyboard','android-keyboard-profile.png');
  const cancel=page.getByRole('button',{name:'إلغاء',exact:true});if(await cancel.count())await cancel.first().click();
  await navigate('/operations/forms/new');
  const formFields=page.locator('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([disabled]):not([readonly]),textarea:not([disabled]):not([readonly])');
  await formFields.first().waitFor();
  await focusAndCheck(formFields.last(),'new form field above keyboard','android-keyboard-form.png');
  await navigate('/');
}catch(error){failure=error.message;console.error(failure);}
finally{
  await writeFile('Documentation/android-keyboard-report.json',JSON.stringify({checkedAt:new Date().toISOString(),platform:'installed APK / Android emulator software keyboard',physicalPhoneTested:false,checks,failure},null,2));
  console.log(JSON.stringify({checks:checks.length,failure}));await browser.close();
}
if(failure)process.exitCode=1;
