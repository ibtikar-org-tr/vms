import { chromium } from '@playwright/test';
import { loginThroughForm } from './test-login.mjs';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const adb = 'D:/Joker/Programming/session/.tools/quran-android/android-sdk/platform-tools/adb.exe';
const serial = process.env.ANDROID_SERIAL || 'emulator-5580';
const run = (...args) => execFileSync(adb, ['-s', serial, ...args], { encoding: 'utf8' }).trim();
let pid = '';
for (let attempt = 0; attempt < 20 && !pid; attempt++) {
  try { pid = run('shell', 'pidof', 'com.ibtikar.vms.local').split(' ')[0]; } catch {}
  if (!pid) await new Promise(resolve => setTimeout(resolve, 500));
}
if (!pid) throw new Error('The Android application must be running.');
run('forward', 'tcp:5942', `localabstract:webview_devtools_remote_${pid}`);
const browser = await chromium.connectOverCDP('http://127.0.0.1:5942', { noDefaults: true });
const page = browser.contexts()[0].pages()[0];
page.setDefaultTimeout(12000);
const out = resolve(root, 'Documentation/screenshots');
await mkdir(out, { recursive: true });
const errors = [], failures = [];
page.on('pageerror', error => errors.push({ url: page.url(), error: error.message }));
page.on('response', response => { if (response.status() >= 500) failures.push({ url: response.url(), status: response.status() }); });
const fixture = JSON.parse(await readFile(resolve(root, 'Documentation/demo-fixtures.json')));
const navigate = async path => {
  await page.evaluate(path => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate')); }, path);
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(350);
};
const report = { startedAt: new Date().toISOString(), platform: 'installed Android APK / real Android WebView', appId: 'com.ibtikar.vms.local', pages: [], checks: [], errors, failures };
try {
  await page.waitForSelector('.mobile-app-shell');
  await page.locator('#ibtikar-launch-overlay').waitFor({state:'detached'});
  await page.screenshot({ path: resolve(out, 'android-welcome.png') });
  if (!await page.locator('.member-workspace').count()) {
    await loginThroughForm(page);
  }
  report.checks.push({ name: 'native login', pass: true });
  const paths = ['/', '/agenda', '/projects', `/projects/${fixture.projectId}`, ...['sub-projects','events','clubs','positions','notes'].map(s => `/projects/${fixture.projectId}/${s}`), '/volunteering', '/events', `/event/${fixture.eventId}`, `/event/${fixture.eventId}/edit`, `/event/${fixture.eventId}/admin`, '/clubs', `/clubs/${fixture.clubId}`, `/clubs/${fixture.clubId}/edit`, `/positions/${fixture.positionId}/edit`, '/community', '/members/9901003', '/profile', '/settings', '/integrations', ...['requests','notifications','hours','attendance','feedback','forms','search','reports','admin'].map(s => `/operations/${s}`), '/operations/forms/new'];
  for (const [index,path] of paths.entries()) {
    await navigate(path);
    // Native HTTP requests run outside Chromium's network-idle accounting.
    // Wait for actual screen content, rather than accepting the app shell alone.
    await page.locator('h1,h2').first().waitFor({state:'visible',timeout:15000});
    const result = await page.evaluate(() => ({ text: document.body.innerText, viewport: innerWidth, width: document.documentElement.scrollWidth, heading: document.querySelector('h1,h2')?.textContent }));
    const fatal = /حدث خطأ غير متوقع|تعذر تحميل الصفحة|Unexpected Application Error|Minified React error/i.test(result.text);
    const row = { path, heading: result.heading, pass: !fatal && result.text.length > 80, overflow: result.width > result.viewport + 3, errorText: fatal ? result.text.slice(-700) : undefined };
    report.pages.push(row);
    if ([0,2,3,10,18,20,21,23].includes(index) || fatal) await page.screenshot({ path: resolve(out, `android-${index}-${path.split('/')[1] || 'home'}.png`), fullPage: false });
    console.log(JSON.stringify(row));
  }
  await navigate('/');
  await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await page.getByRole('link', { name: 'المشاريع', exact: true }).last().click();
  await page.waitForURL('**/projects');
  await page.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
  await page.waitForSelector('.workspace-sidebar[data-open="true"]');
  run('shell', 'input', 'keyevent', '4');
  await page.waitForSelector('.workspace-sidebar[data-open="false"]');
  report.checks.push({ name: 'top menu opens navigation; Android hardware back dismisses it', pass: true });
  await navigate('/');
  await writeFile(resolve(out, 'android-full-screen.png'), execFileSync(adb, ['-s',serial,'exec-out','screencap','-p']));
  const stored = await page.evaluate(() => !!localStorage.getItem('membership-auth-user-v1'));
  report.checks.push({ name: 'session persisted in application sandbox', pass: stored });
} catch (error) {
  report.fatal = error.message;
  await page.screenshot({ path: resolve(out, 'android-test-failure.png') }).catch(() => {});
  console.error(error.message);
} finally {
  report.finishedAt = new Date().toISOString();
  await writeFile(resolve(root, 'Documentation/android-runtime-report.json'), JSON.stringify(report,null,2));
  await browser.close();
}
if (report.fatal || report.pages.some(p => !p.pass) || report.errors.length || report.failures.length) process.exitCode = 1;
