import {chromium} from '@playwright/test';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const logo=(await readFile(resolve(root,'../frontend/public/logo-ivory.svg'),'utf8')).replace(/<\?xml[^>]+>/,'');
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||'C:/Users/CarLos/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'});
try{
  const page=await browser.newPage({viewport:{width:1024,height:1024},deviceScaleFactor:1});
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:1024px;height:1024px}</style>${logo}`);
  await mkdir(resolve(root,'src/assets'),{recursive:true});
  await page.screenshot({path:resolve(root,'src/assets/launch-mark.png'),omitBackground:true});
}finally{await browser.close();}
