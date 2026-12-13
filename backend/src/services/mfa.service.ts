import type { AppBindings } from "../types/bindings";
import { bytesToBase64Url, base64UrlToBytes, sha256Hex } from "../utils/crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes: Uint8Array) {
  let bits = 0,
    value = 0,
    out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
function decode32(s: string) {
  let bits = 0,
    value = 0;
  const bytes: number[] = [];
  for (const char of s.replace(/=+$/, "")) {
    const n = alphabet.indexOf(char);
    if (n < 0) throw new Error("Invalid base32");
    value = (value << 5) | n;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}
export async function totp(secret: string, counter: number, digits = 6) {
  const key = await crypto.subtle.importKey(
    "raw",
    decode32(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const bytes = new ArrayBuffer(8);
  new DataView(bytes).setBigUint64(0, BigInt(counter));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes)),
    offset = mac[mac.length - 1] & 15;
  const n =
    ((mac[offset] & 127) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(n % 10 ** digits).padStart(digits, "0");
}
async function key(env: AppBindings) {
  if (!env.INTERNAL_SECRET)
    throw new Error("MFA encryption key is not configured");
  const material = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`ibtikar-mfa-v1:${env.INTERNAL_SECRET}`),
  );
  return crypto.subtle.importKey("raw", material, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
export async function seal(env: AppBindings, secret: string, member: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)),
    data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(member) },
      await key(env),
      new TextEncoder().encode(secret),
    );
  return `${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(data))}`;
}
async function open(env: AppBindings, value: string, member: string) {
  const [iv, cipher] = value.split(".");
  const data = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(base64UrlToBytes(iv)),
      additionalData: new TextEncoder().encode(member),
    },
    await key(env),
    new Uint8Array(base64UrlToBytes(cipher)),
  );
  return new TextDecoder().decode(data);
}
export async function verifyMfa(
  env: AppBindings,
  member: string,
  code: string,
  setup = false,
) {
  const db = env.VMS_DB,
    row = await db
      .prepare("SELECT * FROM ops_mfa WHERE membership_number=?")
      .bind(member)
      .first<{
        secret: string;
        enabled: number;
        expires_at: number;
        last_counter: number;
        failures: number;
        blocked_until: number;
      }>();
  if (
    !row ||
    (!setup && !row.enabled) ||
    (setup && (row.enabled || row.expires_at < Date.now())) ||
    row.blocked_until > Date.now()
  )
    return false;
  if (!setup && /^[a-f0-9]{24}$/i.test(code)) {
    const recovery = await db
      .prepare(
        "UPDATE ops_mfa_recovery SET used_at=datetime('now') WHERE digest=? AND membership_number=? AND used_at IS NULL RETURNING digest",
      )
      .bind(await sha256Hex(code.toLowerCase()), member)
      .first();
    if (recovery) return true;
  }
  if (/^\d{6}$/.test(code)) {
    const secret = await open(env, row.secret, member),
      counter = Math.floor(Date.now() / 30000);
    for (const n of [counter - 1, counter, counter + 1])
      if (n > row.last_counter && (await totp(secret, n)) === code) {
        const accepted = await db
          .prepare(
            "UPDATE ops_mfa SET last_counter=?,failures=0 WHERE membership_number=? AND last_counter<? AND blocked_until<=? RETURNING membership_number",
          )
          .bind(n, member, n, Date.now())
          .first();
        return !!accepted;
      }
  }
  await db
    .prepare(
      "UPDATE ops_mfa SET failures=failures+1,blocked_until=CASE WHEN (failures+1)%5=0 THEN ? ELSE blocked_until END WHERE membership_number=?",
    )
    .bind(Date.now() + 300000, member)
    .run();
  return false;
}
