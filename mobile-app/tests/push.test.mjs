import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mobilePushConfigured, mobilePushPayload, processMobilePush } from '../../backend/src/services/mobile-push.service.ts';

test('offline mode never queries a push outbox or contacts a provider',async()=>{
  const env={VMS_DB:{prepare(){throw new Error('Unexpected database access')}}};
  assert.equal(mobilePushConfigured(env),false);
  assert.deepEqual(await processMobilePush(env),{configured:false,sent:0,failed:0});
});
test('notification links stay inside the application and carry recipient identity',()=>{
  const data=mobilePushPayload({notification_id:'notice-1',membership_number:'demo',title:'Title',body:'Body',href:'//example.invalid'});
  assert.equal(data.href,'/operations/notifications');assert.equal(data.membership_number,'demo');assert.equal(data.notification_id,'notice-1');
});
async function key(kind) {
  const algorithm=kind==='RSA'?{name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'}:{name:'ECDSA',namedCurve:'P-256'};
  const pair=await crypto.subtle.generateKey(algorithm,true,['sign','verify']);
  const bytes=Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey));
  return {pem:`-----BEGIN PRIVATE KEY-----\n${bytes.toString('base64')}\n-----END PRIVATE KEY-----`,publicKey:pair.publicKey};
}
function database(platform) {
  const changes=[];
  const row={id:'delivery-1',device_id:'device-1',platform,token:'synthetic-token',notification_id:'notice-1',membership_number:'demo',title:'تحديث تجريبي',body:'نص تجريبي',href:'/agenda'};
  return {changes,prepare(sql){return {bind(...values){return {async run(){changes.push({sql,values});return {success:true}},async all(){return {results:[row]}},async first(){return {id:row.id}}}}}}};
}
test('Android provider request uses a visible high-priority notification with sound',async()=>{
  const keys=await key('RSA'),db=database('android'),original=globalThis.fetch,requests=[];
  globalThis.fetch=async(url,init)=>{requests.push({url:String(url),init});return String(url).includes('oauth2')?Response.json({access_token:'mock-oauth',expires_in:3600}):Response.json({name:'mock-message'});};
  try {
    const env={MOBILE_PUSH_ENABLED:'true',FCM_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'synthetic-project',client_email:'test@example.invalid',private_key:keys.pem}),VMS_DB:db};
    assert.equal((await processMobilePush(env)).sent,1);
    const payload=JSON.parse(requests.at(-1).init.body).message;
    assert.ok(payload.notification.title);assert.equal(payload.android.priority,'HIGH');assert.equal(payload.android.notification.sound,'ibtikar_message');assert.equal(payload.android.notification.channel_id,'ibtikar-messages-v1');
    const assertion=new URLSearchParams(requests[0].init.body).get('assertion');
    const [header,body,signature]=assertion.split('.');
    assert.equal(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',keys.publicKey,Buffer.from(signature,'base64url'),new TextEncoder().encode(`${header}.${body}`)),true);
  }finally{globalThis.fetch=original;}
});
test('iOS provider request is an alert with default sound and a valid signed token',async()=>{
  const keys=await key('EC'),db=database('ios'),original=globalThis.fetch,requests=[];
  globalThis.fetch=async(url,init)=>{requests.push({url:String(url),init});return new Response(null,{status:200});};
  try {
    const env={MOBILE_PUSH_ENABLED:'true',APNS_PRIVATE_KEY:keys.pem,APNS_KEY_ID:'synthetic-key',APNS_TEAM_ID:'synthetic-team',APNS_TOPIC:'com.example.invalid',APNS_SANDBOX:'true',VMS_DB:db};
    assert.equal((await processMobilePush(env)).sent,1);
    const {init,url}=requests[0],payload=JSON.parse(init.body);
    assert.ok(url.startsWith('https://api.sandbox.push.apple.com/'));assert.equal(init.headers['apns-push-type'],'alert');assert.equal(payload.aps.sound,'default');
    const [header,body,signature]=init.headers.authorization.slice(7).split('.');
    assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,Buffer.from(signature,'base64url'),new TextEncoder().encode(`${header}.${body}`)),true);
  }finally{globalThis.fetch=original;}
});
test('rejected provider tokens are disabled and failure remains retryable',async()=>{
  const keys=await key('EC'),db=database('ios'),original=globalThis.fetch;
  globalThis.fetch=async()=>new Response(null,{status:410});
  try {
    const env={MOBILE_PUSH_ENABLED:'true',APNS_PRIVATE_KEY:keys.pem,APNS_KEY_ID:'synthetic-key',APNS_TEAM_ID:'synthetic-team',APNS_TOPIC:'com.example.invalid',VMS_DB:db};
    const result=await processMobilePush(env);assert.equal(result.failed,1);assert.equal(result.sent,0);
    assert.ok(db.changes.some(c=>c.sql.includes('enabled=0')));assert.ok(db.changes.some(c=>c.sql.includes("status='failed'")));
  }finally{globalThis.fetch=original;}
});
