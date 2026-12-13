import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const settingsPath = resolve(root, 'backend/.wrangler/review/settings.json');
const settings = { ...(existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, 'utf8')) : {}), ...process.env };
const config = JSON.parse(readFileSync(resolve(root, 'backend/wrangler.review.example.json'), 'utf8'));
const account = settings.CLOUDFLARE_ACCOUNT_ID;
const origin = settings.REVIEW_ORIGIN;
if (!/^[a-f\d]{32}$/i.test(account || '')) throw new Error('Set CLOUDFLARE_ACCOUNT_ID to your own review account.');
const url = new URL(origin || '');
if (url.protocol !== 'https:' || !url.hostname.endsWith('.workers.dev') || url.pathname !== '/' || url.search || url.hash) {
  throw new Error('REVIEW_ORIGIN must be the dedicated HTTPS workers.dev review origin.');
}
config.account_id = account;
for (const database of config.d1_databases) {
  const id = settings[database.database_id];
  if (!/^[a-f\d-]{36}$/i.test(id || '')) throw new Error(`Set ${database.database_id} to a new review database UUID.`);
  database.database_id = id;
}
if (settings.REVIEW_IMAGES_KV_ID) {
  if (!/^[a-f\d]{32}$/i.test(settings.REVIEW_IMAGES_KV_ID)) throw new Error('Invalid review images namespace.');
  delete config.r2_buckets;
  config.kv_namespaces = [{ binding: 'REVIEW_IMAGES', id: settings.REVIEW_IMAGES_KV_ID }];
}
config.vars.FRONTEND_BASE_URL = url.origin;
config.vars.CORS_ALLOW_ORIGINS = url.origin;
config.main = resolve(root, 'backend/src/review-worker.ts');
config.assets.directory = resolve(root, 'frontend/dist');
// Matching assets bypass the Worker, so configure their response headers too.
if (existsSync(config.assets.directory)) {
  const headersPath = resolve(config.assets.directory, '_headers');
  const headers = existsSync(headersPath) ? readFileSync(headersPath, 'utf8') : '';
  if (!headers.includes('X-Robots-Tag: noindex, nofollow')) {
    writeFileSync(headersPath, headers + '\n/*\n  X-Robots-Tag: noindex, nofollow\n');
  }
}
const output = resolve(root, 'backend/.wrangler/review/wrangler.json');
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(config, null, 2) + '\n');
console.log('Generated dedicated review config. Production config was not used.');
