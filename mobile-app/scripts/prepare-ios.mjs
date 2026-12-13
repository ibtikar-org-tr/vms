import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import xcode from 'xcode';
const root = fileURLToPath(new URL('../', import.meta.url));
const app = resolve(root, 'ios/App/App');
const projectPath = resolve(root, 'ios/App/App.xcodeproj/project.pbxproj');
const project = xcode.project(projectPath);project.parseSync();
const group = project.pbxGroupByName('App');
const groups = project.hash.project.objects.PBXGroup;
const groupId = Object.keys(groups).find(key => groups[key] === group);
if (!groupId) throw new Error('The iOS App group is missing.');
const references = () => Object.values(project.pbxFileReferenceSection()).filter(x => typeof x === 'object');
if (!references().some(x => String(x.path).includes('IbtikarBridgeViewController.swift'))) project.addSourceFile('IbtikarBridgeViewController.swift', {}, groupId);
for (const file of ['PrivacyInfo.xcprivacy', 'ibtikar_message.wav']) {
  if (!references().some(x => String(x.path).includes(file))) {
    const resource = project.addFile(file, groupId);
    resource.uuid = project.generateUuid();resource.group = 'Resources';
    project.addToPbxBuildFileSection(resource);project.addToPbxResourcesBuildPhase(resource);
  }
}
if (!references().some(x => String(x.path).includes('App.entitlements'))) project.addFile('App.entitlements', groupId);
const settings = project.pbxXCBuildConfigurationSection();
for (const value of Object.values(settings)) {
  if (!value?.buildSettings) continue;
  const config = value.buildSettings;
  if (config.IPHONEOS_DEPLOYMENT_TARGET) config.IPHONEOS_DEPLOYMENT_TARGET = '16.4';
  if (!config.PRODUCT_BUNDLE_IDENTIFIER) continue;
  config.CODE_SIGN_ENTITLEMENTS = 'App/App.entitlements';
  config.APS_ENVIRONMENT = value.name === 'Release' ? 'production' : 'development';
  config.MARKETING_VERSION = '0.1.0';
}
await writeFile(projectPath, project.writeSync());
const configPath = resolve(app, 'capacitor.config.json');
const nativeConfig = JSON.parse(await readFile(configPath, 'utf8'));
nativeConfig.ios = { ...nativeConfig.ios, contentInset: 'never', preferredContentMode: 'mobile' };
nativeConfig.plugins.StatusBar = { ...nativeConfig.plugins.StatusBar, overlaysWebView: true, style: 'DARK' };
await writeFile(configPath, JSON.stringify(nativeConfig, null, 2));
try { await copyFile(resolve(root, 'android/app/src/main/res/raw/ibtikar_message.wav'), resolve(app, 'ibtikar_message.wav')); }
catch (error) { if (error.code !== 'ENOENT') throw error; await readFile(resolve(app, 'ibtikar_message.wav')); }
const splash = resolve(app, 'Assets.xcassets/Splash.imageset');
await mkdir(splash, { recursive: true });
await copyFile(resolve(root, 'src/assets/launch-mark.png'), resolve(splash, 'brand-launch.png'));
await writeFile(resolve(splash, 'Contents.json'), JSON.stringify({ images: [{ idiom: 'universal', filename: 'brand-launch.png' }], info: { author: 'xcode', version: 1 } }, null, 2));
const launch = resolve(app, 'Base.lproj/LaunchScreen.storyboard');
let launchXml = await readFile(launch, 'utf8');
launchXml = launchXml.replace('contentMode="scaleAspectFill"', 'contentMode="scaleAspectFit"').replace('<color key="backgroundColor" systemColor="systemBackgroundColor"/>', '<color key="backgroundColor" red="0.062745098" green="0.235294118" blue="0.203921569" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>');
await writeFile(launch, launchXml);
console.log('Prepared iOS source, privacy manifest, sound, branding, safe areas, and iOS 16.4 minimum.');
