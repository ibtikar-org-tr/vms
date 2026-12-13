import type { AppBindings } from '../types/bindings';

export const MOBILE_NOTIFICATION_CHANNEL = 'ibtikar-messages-v1';
export function mobilePushConfigured(env: AppBindings) {
  return env.MOBILE_PUSH_ENABLED === 'true' && !!(env.FCM_SERVICE_ACCOUNT_JSON || (env.APNS_PRIVATE_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_TOPIC));
}
function base64url(value: string | Uint8Array) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  let result = ''; for (const byte of bytes) result += String.fromCharCode(byte);
  return btoa(result).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
async function signedJwt(header: object, payload: object, pem: string, kind: 'RSA' | 'EC') {
  const bytes = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const algorithm = kind === 'RSA' ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } : { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('pkcs8', bytes, algorithm, false, ['sign']);
  const message = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(message));
  return `${message}.${base64url(new Uint8Array(signature))}`;
}
let googleToken: { email: string; token: string; expires: number } | null = null;
async function fcmAuth(env: AppBindings) {
  const account = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON || '{}') as { project_id: string; client_email: string; private_key: string };
  if (!account.project_id || !account.client_email || !account.private_key) throw new Error('FCM configuration is incomplete');
  const now = Math.floor(Date.now() / 1000);
  if (googleToken?.email === account.client_email && googleToken.expires > now + 60) return { project: account.project_id, token: googleToken.token };
  const assertion = await signedJwt({ alg: 'RS256', typ: 'JWT' }, { iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }, account.private_key, 'RSA');
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`FCM authorization failed (${response.status})`);
  const data = await response.json() as { access_token: string; expires_in: number };
  googleToken = { email: account.client_email, token: data.access_token, expires: now + data.expires_in };
  return { project: account.project_id, token: data.access_token };
}
type PushRow = { id: string; device_id: string; platform: string; token: string; notification_id: string; membership_number: string; title: string; body: string; href: string };
export function mobilePushPayload(row: Omit<PushRow, 'id' | 'device_id' | 'platform' | 'token'>) {
  const href = /^\/(?!\/)/.test(row.href) ? row.href : '/operations/notifications';
  return { notification_id: row.notification_id, membership_number: row.membership_number, href };
}
async function send(env: AppBindings, row: PushRow) {
  const data = mobilePushPayload(row);
  if (row.platform === 'android') {
    if (!env.FCM_SERVICE_ACCOUNT_JSON) throw new Error('FCM configuration is incomplete');
    const auth = await fcmAuth(env);
    return fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(auth.project)}/messages:send`, { method: 'POST', headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { token: row.token, notification: { title: row.title, body: row.body }, data, android: { priority: 'HIGH', ttl: '86400s', notification: { channel_id: MOBILE_NOTIFICATION_CHANNEL, sound: 'ibtikar_message', icon: 'ic_stat_ibtikar', tag: row.notification_id } } } }), signal: AbortSignal.timeout(10000) });
  }
  if (!env.APNS_PRIVATE_KEY || !env.APNS_KEY_ID || !env.APNS_TEAM_ID || !env.APNS_TOPIC) throw new Error('APNs configuration is incomplete');
  const jwt = await signedJwt({ alg: 'ES256', kid: env.APNS_KEY_ID }, { iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) }, env.APNS_PRIVATE_KEY, 'EC');
  const host = env.APNS_SANDBOX === 'true' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
  return fetch(`https://${host}/3/device/${encodeURIComponent(row.token)}`, { method: 'POST', headers: { authorization: `bearer ${jwt}`, 'apns-topic': env.APNS_TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10', 'Content-Type': 'application/json' }, body: JSON.stringify({ aps: { alert: { title: row.title, body: row.body }, sound: 'default', 'thread-id': 'ibtikar' }, ...data }), signal: AbortSignal.timeout(10000) });
}

export async function processMobilePush(env: AppBindings, dedupeKey?: string) {
  // No provider calls or extra database assumptions in the existing offline environment.
  if (!mobilePushConfigured(env)) return { configured: false, sent: 0, failed: 0 };
  const db = env.VMS_DB;
  await db.prepare(`INSERT OR IGNORE INTO mobile_push_deliveries(id,notification_id,device_id)
    SELECT n.id||':'||d.device_id,n.id,d.device_id FROM ops_notifications n
    JOIN mobile_push_devices d ON d.membership_number=n.membership_number AND d.enabled=1
    LEFT JOIN ops_preferences p ON p.membership_number=n.membership_number
    WHERE COALESCE(p.in_app,1)=1 AND n.created_at>=d.created_at AND n.created_at>=datetime('now','-1 day')
    AND NOT EXISTS(SELECT 1 FROM mobile_push_deliveries q WHERE q.notification_id=n.id AND q.device_id=d.device_id)
    AND (? IS NULL OR n.dedupe_key=?) LIMIT 1000`).bind(dedupeKey || null, dedupeKey || null).run();
  const rows = (await db.prepare(`SELECT q.id,q.device_id,q.notification_id,d.platform,d.token,n.membership_number,n.title,n.body,n.href
    FROM mobile_push_deliveries q JOIN ops_notifications n ON n.id=q.notification_id
    JOIN mobile_push_devices d ON d.device_id=q.device_id AND d.membership_number=n.membership_number AND d.enabled=1
    LEFT JOIN ops_preferences p ON p.membership_number=n.membership_number
    WHERE COALESCE(p.in_app,1)=1 AND q.attempts<5 AND (q.status='pending' OR (q.status='failed' AND q.updated_at<datetime('now','-1 minute')) OR (q.status='sending' AND q.updated_at<datetime('now','-5 minutes')))
    AND (? IS NULL OR n.dedupe_key=?) ORDER BY q.created_at LIMIT 25`).bind(dedupeKey || null, dedupeKey || null).all<PushRow>()).results;
  let sent=0,failed=0;
  for (const row of rows) {
    const claimed=await db.prepare("UPDATE mobile_push_deliveries SET status='sending',attempts=attempts+1,updated_at=datetime('now') WHERE id=? AND attempts<5 AND (status IN ('pending','failed') OR (status='sending' AND updated_at<datetime('now','-5 minutes'))) RETURNING id").bind(row.id).first();
    if(!claimed)continue;
    try {
      const response=await send(env,row);
      if(!response.ok) {
        if(response.status===404||response.status===410)await db.prepare('UPDATE mobile_push_devices SET enabled=0 WHERE device_id=?').bind(row.device_id).run();
        throw new Error(`Push provider rejected delivery (${response.status})`);
      }
      await db.prepare("UPDATE mobile_push_deliveries SET status='sent',last_error=NULL,updated_at=datetime('now') WHERE id=?").bind(row.id).run();sent++;
    }catch(error){await db.prepare("UPDATE mobile_push_deliveries SET status='failed',last_error=?,updated_at=datetime('now') WHERE id=?").bind(error instanceof Error?error.message.slice(0,150):'Push failed',row.id).run();failed++;}
  }
  return {configured:true,sent,failed};
}
