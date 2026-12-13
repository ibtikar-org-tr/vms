import type { D1DatabaseLike } from '../types/bindings'

const WINDOW_SECONDS = 600
// Atomic reservations shared across Worker instances, not process-local counters.
export async function allowLoginAttempt(db: D1DatabaseLike, scope: 'ip' | 'account', value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${scope}:${value.toLowerCase().trim()}`))
  const bucket = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  const row = await db.prepare(`INSERT INTO auth_attempt_buckets(bucket,started_at,attempts) VALUES(?,unixepoch(),1)
    ON CONFLICT(bucket) DO UPDATE SET
      attempts=CASE WHEN started_at<=unixepoch()-? THEN 1 ELSE attempts+1 END,
      started_at=CASE WHEN started_at<=unixepoch()-? THEN unixepoch() ELSE started_at END
    RETURNING attempts`).bind(bucket, WINDOW_SECONDS, WINDOW_SECONDS).first<{attempts:number}>()
  return { allowed: !!row && row.attempts <= (scope === 'account' ? 20 : 150), bucket }
}
export async function clearAccountAttempts(db: D1DatabaseLike, bucket: string) {
  await db.prepare('DELETE FROM auth_attempt_buckets WHERE bucket=?').bind(bucket).run()
}
