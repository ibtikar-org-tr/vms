import { build } from '../../frontend/node_modules/vite/dist/node/index.js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { mobileEnvironment } from './environment.mjs';
const environment = mobileEnvironment(process.env);
const config = JSON.parse(await readFile(new URL('../capacitor.config.json', import.meta.url)));
if (!environment.local && !environment.temporary && (config.appId.endsWith('.local') || config.android?.webContentsDebuggingEnabled || config.android?.allowMixedContent)) {
  throw new Error('A production build requires a separate reviewed app configuration; the local debug configuration cannot be published.');
}
await build({ configFile: new URL('../vite.config.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), configLoader: 'native', logLevel: 'warn' });
await mkdir(new URL('../www', import.meta.url), { recursive: true });
await writeFile(new URL('../www/mobile-build.json', import.meta.url), JSON.stringify({ mode: environment.temporary ? 'temporary-tunnel' : environment.local ? 'local-demo' : 'remote', apiOrigin: environment.origin, builtAt: new Date().toISOString(), appId: config.appId }, null, 2));
console.log('Built bundled mobile UI:', environment.origin);
