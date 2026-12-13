import { chromium } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
// Keep the approved original artwork in the project; never regenerate its styling.
const artwork = `data:image/png;base64,${(await readFile(resolve(root, 'src/assets/app-icon-selected.png'))).toString('base64')}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || 'C:/Users/CarLos/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe' });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const outputs = [
    ...[['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]].flatMap(([density,size]) => [
      ...['ic_launcher.png','ic_launcher_round.png'].map(name => [`android/app/src/main/res/mipmap-${density}/${name}`, size]),
      [`android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`, Math.round(size * 108 / 48), true],
    ]),
    ['ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024],
    ['Documentation/screenshots/app-icon.png',512],
  ];
  for (const [path, size, adaptive] of outputs) {
    await mkdir(resolve(root, path, '..'), { recursive: true });
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{display:block}</style><canvas width="${size}" height="${size}"></canvas>`);
    await page.evaluate(async ({artwork,size,adaptive}) => {
      const image = new Image();image.src = artwork;await image.decode();
      const ctx = document.querySelector('canvas').getContext('2d');
      ctx.imageSmoothingEnabled = true;ctx.imageSmoothingQuality = 'high';
      // Android crops the outer 18dp on each side of its 108dp adaptive layer.
      // Place the full approved image inside the visible 72dp, retaining its margins.
      const side = adaptive ? size * 72 / 108 : size;
      const inset = (size - side) / 2;
      ctx.drawImage(image,inset,inset,side,side);
    },{artwork,size,adaptive:!!adaptive});
    await page.screenshot({ path: resolve(root, path), omitBackground: !!adaptive });
  }
} finally { await browser.close(); }
console.log('Exported approved icon artwork for Android adaptive/legacy and iOS launchers.');
