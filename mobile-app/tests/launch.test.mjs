import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {injectLaunchScreen} from '../scripts/launch-html.mjs';
test('launch overlay is in the initial HTML before React and uses the existing logo',()=>{
  const html=injectLaunchScreen('<html><head></head><body><div id="root"></div></body></html>');
  assert.ok(html.indexOf('id="ibtikar-launch-overlay"')<html.indexOf('id="root"'));
  assert.match(html,/<svg/);assert.match(html,/#103c34/);assert.match(html,/__ibtikarBootStartedAt=performance\.now/);
});
test('native launch is green, unbranded demo controls are absent, and native splash is not hidden immediately',async()=>{
  const config=JSON.parse(await readFile(new URL('../capacitor.config.json',import.meta.url),'utf8'));
  assert.equal(config.plugins.SplashScreen.launchAutoHide,false);assert.equal(config.plugins.SplashScreen.launchShowDuration,500);assert.equal(config.plugins.SplashScreen.showSpinner,false);
  const shell=await readFile(new URL('../src/MobileShell.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(shell,/mobile-demo-bar|showAccounts|demoLogin|حسابات التجربة|LocalDemo!2026/);
  const launch=await readFile(new URL('../src/useLaunchScreen.ts',import.meta.url),'utf8');
  assert.match(launch,/500 - \(performance\.now\(\) - started\)/);assert.match(launch,/document\.fonts\.ready/);
});
