import { readFile, access, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import plist from 'plist';
import xcode from 'xcode';
export async function validateIos(root = fileURLToPath(new URL('../', import.meta.url))) {
  const checks=[];
  const check=(condition,name)=>{if(!condition)throw new Error(name);checks.push({name,pass:true});};
  const app=resolve(root,'ios/App/App');
  const info=plist.parse(await readFile(resolve(app,'Info.plist'),'utf8'));
  const privacy=plist.parse(await readFile(resolve(app,'PrivacyInfo.xcprivacy'),'utf8'));
  const entitlements=plist.parse(await readFile(resolve(app,'App.entitlements'),'utf8'));
  const config=JSON.parse(await readFile(resolve(app,'capacitor.config.json'),'utf8'));
  const project=xcode.project(resolve(root,'ios/App/App.xcodeproj/project.pbxproj'));project.parseSync();
  const objects=project.hash.project.objects;
  const refs=objects.PBXFileReference;
  function inPhase(filename,phase) {
    const ref=Object.keys(refs).find(k=>typeof refs[k]==='object'&&String(refs[k].path).replaceAll('"','')===filename);
    const build=Object.keys(objects.PBXBuildFile).find(k=>objects.PBXBuildFile[k]?.fileRef===ref);
    return !!build&&Object.values(objects[phase]).some(p=>p?.files?.some(f=>f.value===build));
  }
  check(info.CFBundleDevelopmentRegion==='ar'&&info.CFBundleLocalizations.includes('ar'),'Arabic localization');
  check(info.UIRequiredDeviceCapabilities.includes('arm64'),'Modern iPhone architecture');
  for(const key of ['NSCameraUsageDescription','NSPhotoLibraryUsageDescription','NSPhotoLibraryAddUsageDescription']) check(!!info[key],key);
  check(privacy.NSPrivacyTracking===false,'No tracking declaration');
  for(const [category,reason] of [['UserDefaults','CA92.1'],['FileTimestamp','C617.1']])check(privacy.NSPrivacyAccessedAPITypes.some(v=>v.NSPrivacyAccessedAPIType.endsWith(category)&&v.NSPrivacyAccessedAPITypeReasons.includes(reason)),`Required API reason: ${category}`);
  check(inPhase('PrivacyInfo.xcprivacy','PBXResourcesBuildPhase'),'Privacy manifest bundled as resource');
  check(inPhase('ibtikar_message.wav','PBXResourcesBuildPhase'),'Notification audio bundled as resource');
  check(inPhase('IbtikarBridgeViewController.swift','PBXSourcesBuildPhase'),'Native bridge included in compilation');
  const configurations=Object.values(objects.XCBuildConfiguration).filter(c=>c?.buildSettings?.PRODUCT_BUNDLE_IDENTIFIER);
  check(configurations.length===2,'Debug and Release configurations exist');
  check(configurations.every(c=>Number(c.buildSettings.IPHONEOS_DEPLOYMENT_TARGET)>=16.4),'Minimum iOS version matches frontend capabilities');
  check(configurations.find(c=>c.name==='Debug')?.buildSettings.APS_ENVIRONMENT==='development','Development push environment');
  check(configurations.find(c=>c.name==='Release')?.buildSettings.APS_ENVIRONMENT==='production','Release push environment');
  check(entitlements['aps-environment']==='$(APS_ENVIRONMENT)','Push entitlement uses the selected build configuration');
  check(config.ios.contentInset==='never'&&config.plugins.StatusBar.overlaysWebView===true,'Safe areas have one owner');
  check(config.plugins.StatusBar.style==='DARK','Dark status icons contrast with the light safe area');
  check(!info.UIMainStoryboardFile&&!info.UIApplicationSceneManifest.UISceneConfigurations.UIWindowSceneSessionRoleApplication[0].UISceneStoryboardFile,'Programmatic scene creates exactly one web view');
  check(['sound','alert'].every(v=>config.plugins.PushNotifications.presentationOptions.includes(v)),'Foreground push presentation includes alert and sound');
  const icon=JSON.parse(await readFile(resolve(app,'Assets.xcassets/AppIcon.appiconset/Contents.json'),'utf8'));
  await access(resolve(app,'Assets.xcassets/AppIcon.appiconset',icon.images[0].filename));
  await access(resolve(root,'www/index.html'));
  const sound=await readFile(resolve(app,'ibtikar_message.wav'));
  check(sound.toString('ascii',0,4)==='RIFF'&&sound.toString('ascii',8,12)==='WAVE','Valid notification sound');
  check(!await readFile(resolve(app,'SceneDelegate.swift'),'utf8').then(s=>s.includes('rootViewController = CAPBridgeViewController()')),'Scene uses the app-specific native bridge');
  return {checkedAt:new Date().toISOString(),checks,sourceValidated:true,nativeBuildPerformed:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const result=await validateIos();
  await mkdir(new URL('../Documentation',import.meta.url),{recursive:true});
  await writeFile(new URL('../Documentation/ios-source-validation.json',import.meta.url),JSON.stringify(result,null,2));
  console.log(`PASS: ${result.checks.length} iOS project checks. Native compilation still requires macOS/Xcode.`);
}
