import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateIos } from '../scripts/validate-ios.mjs';
test('iOS native project includes its bridge, privacy manifest, sound and correct configurations',async()=>{
  const result=await validateIos();assert.ok(result.checks.length>=20);assert.equal(result.nativeBuildPerformed,false);
});
test('iOS scene forwards application links to Capacitor',async()=>{
  const scene=await readFile(new URL('../ios/App/App/SceneDelegate.swift',import.meta.url),'utf8');
  assert.match(scene,/SceneDelegateProxy\.shared\.scene\(scene, openURLContexts:/);
  assert.match(scene,/SceneDelegateProxy\.shared\.scene\(scene, continue:/);
});
