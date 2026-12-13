import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const adb='D:/Joker/Programming/session/.tools/quran-android/android-sdk/platform-tools/adb.exe';
const serial=process.env.ANDROID_SERIAL||'emulator-5580';
const run=(...args)=>execFileSync(adb,['-s',serial,...args],{encoding:'utf8'}).trim();
const pid=run('shell','pidof','com.ibtikar.vms.local').split(' ')[0];run('forward','tcp:5942',`localabstract:webview_devtools_remote_${pid}`);
const browser=await chromium.connectOverCDP('http://127.0.0.1:5942',{noDefaults:true});
const page=browser.contexts()[0].pages()[0];page.setDefaultTimeout(10000);
const checks=[];let failure;
const navigate=async path=>{await page.evaluate(path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},path);await page.waitForLoadState('networkidle',{timeout:8000}).catch(()=>{});};
try {
  await navigate('/profile');
  const edit = page.getByRole('button',{name:'تعديل الملف',exact:true});
  if (await edit.count()) await edit.click();
  const input=page.locator('input:not([type=file]):not([type=hidden]):not([disabled]):not([readonly])').first();
  const original=await input.inputValue();
  await input.click();await input.fill(`${original} اختبار`);
  const ime=run('shell','dumpsys','input_method');
  checks.push({name:'Android software keyboard opens for profile field',pass:/mInputShown=true|mIsInputViewShown=true|isInputViewShown=true/.test(ime)});
  if(checks.at(-1).pass) {run('shell','input','keyevent','4');await page.waitForTimeout(350);}
  const dirty=await page.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});dispatchEvent(event);return event.defaultPrevented;});
  assert.equal(dirty,true,'profile unsaved-change handler is active');
  run('shell','input','keyevent','4');await page.waitForTimeout(500);
  run('shell','uiautomator','dump','/sdcard/ibtikar-native-dialog.xml');
  const dialog=run('shell','cat','/sdcard/ibtikar-native-dialog.xml');
  assert.match(dialog,/تغييرات غير محفوظة|البقاء|مغادرة/);
  checks.push({name:'hardware Back asks before discarding edited profile data',pass:true});
  await writeFile(resolve(root,'Documentation/screenshots/android-unsaved-dialog.png'),execFileSync(adb,['-s',serial,'exec-out','screencap','-p']));
  run('shell','input','keyevent','4');await page.waitForTimeout(300);
  assert.ok(page.url().endsWith('/profile'));
  assert.equal(await input.inputValue(),`${original} اختبار`);
  checks.push({name:'cancelling native confirmation retains edits',pass:true});
  await input.fill(original);
  await page.getByRole('button',{name:'إلغاء',exact:true}).first().click();
  await navigate('/');
  run('reverse','--remove','tcp:5930');
  await page.evaluate(()=>dispatchEvent(new Event('focus')));
  // Simulate app resume using the native foreground lifecycle.
  run('shell','input','keyevent','3');
  run('shell','am','start','-n','com.ibtikar.vms.local/.MainActivity');
  await page.locator('.mobile-connection').waitFor({state:'visible',timeout:15000});
  checks.push({name:'local server disconnection shows a recoverable connection message',pass:true});
  run('reverse','tcp:5930','tcp:5930');
  await page.getByRole('button',{name:'إعادة محاولة الاتصال',exact:true}).click();
  await page.locator('.mobile-connection').waitFor({state:'detached',timeout:15000});
  checks.push({name:'retry reconnects without clearing the user session',pass:await page.locator('.member-workspace').isVisible()});
  await page.reload({waitUntil:'networkidle'});
  await page.locator('.member-workspace').waitFor();
  checks.push({name:'session survives WebView reload',pass:true});
} catch(error){failure=error.message;console.error(failure);}
finally {
  run('reverse','tcp:5930','tcp:5930');
  await writeFile(resolve(root,'Documentation/android-interaction-report.json'),JSON.stringify({finishedAt:new Date().toISOString(),checks,failure},null,2));
  console.log(JSON.stringify({checks,failure}));await browser.close();
}
if(failure||checks.some(c=>!c.pass))process.exitCode=1;
