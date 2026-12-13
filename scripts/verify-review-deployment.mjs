import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const { REVIEW_ORIGIN: origin } = read('backend/.wrangler/review/settings.json');
const credentials = read('backend/.wrangler/review/bootstrap/credentials.json');
assert(new URL(origin).hostname.startsWith('ibtikar-vms-review.') && origin.endsWith('.workers.dev'));
const base = origin + '/ms/membership-app/api';
async function request(path, token, body) {
  return fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
}
const home = await fetch(origin);
assert.equal(home.status, 200);
assert.match(await home.text(), /<html|<!doctype html/i);
assert.equal(home.headers.get('x-robots-tag'), 'noindex, nofollow');
assert.equal((await request('/health')).status, 200);
assert.equal((await request('/engagement/community')).status, 401);
for (const [label, member] of [['admin', credentials.admin], ['member', credentials.member]]) {
  const login = await request('/login', null, { identifier: member, password: credentials.password });
  assert.equal(login.status, 200, `${label} login: ${login.status}`);
  const session = await login.json();
  assert(session.accessToken);
  assert.equal((await request('/operations/overview', session.accessToken)).status, 200);
  const profile = await request('/engagement/members/9901003', session.accessToken);
  assert.equal(profile.status, 200);
  if (label === 'member') {
    const data = await profile.json();
    assert.equal(data.email, null);
    assert.equal((await request('/assembly/members/export', session.accessToken)).status, 403);
  } else {
    const csv = await request('/assembly/members/export', session.accessToken);
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), /review1@example\.invalid/);
  }
  const logout = await request('/logout', session.accessToken, {});
  assert.equal(logout.status, 200);
  console.log(`PASS deployed ${label}: login, overview, profile and export permissions, logout.`);
}
assert.equal((await fetch(origin + '/ms/chatbot/chat', { method: 'POST' })).status, 503);
console.log('PASS deployed SPA, API health, anonymous rejection and disabled external-service isolation.');
