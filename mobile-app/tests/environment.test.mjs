import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mobileEnvironment } from '../scripts/environment.mjs';
test('WiFi development requires explicit opt-in and a private IPv4 address',()=>{
  assert.throws(()=>mobileEnvironment({MOBILE_API_ORIGIN:'http://192.168.1.38:5941'}));
  assert.equal(mobileEnvironment({MOBILE_API_ORIGIN:'http://192.168.1.38:5941',MOBILE_LOCAL_WIFI:'true'}).local,true);
  assert.throws(()=>mobileEnvironment({MOBILE_API_ORIGIN:'http://26.75.49.167:5941',MOBILE_LOCAL_WIFI:'true'}));
});
test('local builds default exclusively to the existing loopback proxy', () => {
  assert.deepEqual(mobileEnvironment({}), { origin: 'http://127.0.0.1:5930', local: true });
});
test('remote targets require an explicit flag and TLS', () => {
  assert.throws(() => mobileEnvironment({ MOBILE_API_ORIGIN: 'https://example.invalid' }));
  assert.throws(() => mobileEnvironment({ MOBILE_API_ORIGIN: 'http://example.invalid', MOBILE_ALLOW_REMOTE: 'true' }));
  assert.equal(mobileEnvironment({ MOBILE_API_ORIGIN: 'https://example.invalid', MOBILE_ALLOW_REMOTE: 'true' }).local, false);
});
test('temporary demo exception is restricted to explicit HTTPS Quick Tunnels',()=>{
  const flags={MOBILE_TEMPORARY_TUNNEL:'true',MOBILE_ALLOW_REMOTE:'true'};
  assert.equal(mobileEnvironment({...flags,MOBILE_API_ORIGIN:'https://demo-test.trycloudflare.com'}).temporary,true);
  for(const origin of ['https://example.com','http://demo.trycloudflare.com','https://demo.trycloudflare.com.evil.invalid','https://demo.trycloudflare.com:8443'])assert.throws(()=>mobileEnvironment({...flags,MOBILE_API_ORIGIN:origin}));
  assert.throws(()=>mobileEnvironment({MOBILE_TEMPORARY_TUNNEL:'true',MOBILE_API_ORIGIN:'https://demo.trycloudflare.com'}));
});
test('credentials, paths and deceptive local domains are refused', () => {
  for (const origin of ['http://user:pass@localhost', 'http://localhost/api', 'http://localhost?q=1', 'http://localhost.evil.invalid']) {
    assert.throws(() => mobileEnvironment({ MOBILE_API_ORIGIN: origin }));
  }
});
