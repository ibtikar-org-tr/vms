// Generates a NEW synthetic review dataset. Never reads local or production databases.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync, randomBytes, pbkdf2Sync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'backend/.wrangler/review/bootstrap');
mkdirSync(output, { recursive: true });
if (existsSync(resolve(output, 'credentials.json'))) {
  console.log('Existing review bootstrap preserved. Do not re-import it into an initialized database.');
  process.exit(0);
}
const read = path => readFileSync(resolve(root, path), 'utf8');
const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
const password = 'Review!' + randomBytes(18).toString('base64url');
const salt = randomBytes(16);
const hash = `pbkdf2_sha256$100000$${salt.toString('base64')}$${pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('base64')}`;
let members = read('database/members/main.sql');
members += '\n' + read('database/members/main_2026_10_17_email_verified.sql');
members += '\n' + read('database/members/migrations/2026_11_27_1_profile_interests.sql');
for (let index = 1; index <= 12; index++) {
  const id = '9901' + String(index).padStart(3, '0');
  const name = index === 1 ? 'مدير نسخة المراجعة' : `عضو مراجعة تجريبي ${index}`;
  members += `\nINSERT INTO users(membership_number,email,password_hash,role,email_verified) VALUES(${quote(id)},${quote(`review${index}@example.invalid`)},${quote(hash)},${quote(index === 1 ? 'admin' : 'member')},1);`;
  // Negative synthetic marker satisfies the existing activation gate; no real bot/account is linked.
  members += `\nINSERT INTO user_info(membership_number,en_name,ar_name,telegram_id,country,city,biography) VALUES(${quote(id)},${quote(`Synthetic Review Member ${index}`)},${quote(name)},${quote('-review-' + index)},'TR','تجربة','حساب وهمي للمراجعة، لا يمثل شخصًا حقيقيًا.');`;
  members += `\nINSERT INTO user_registration_info(membership_number,interest_in_volunteering) VALUES(${quote(id)},'yes');`;
}
let work = read('database/vms/main.sql');
const addons = [
  '2026_11_24_1_operations.sql', '2026_11_24_2_task_completion.sql',
  '2026_11_24_3_member_privacy.sql', '2026_11_24_4_attendance.sql',
  '2026_11_24_5_feedback.sql', '2026_11_26_1_public_forms.sql',
  '2026_11_26_2_position_attendance.sql', '2026_11_26_3_assembly_in_app.sql',
  '2026_11_26_4_notification_retention.sql', '2026_11_26_5_retire_shift_booking.sql',
  '2026_11_27_1_attendance_hours.sql', '2026_12_01_1_mobile_push.sql',
  '2026_12_04_1_application_admin_notes.sql', '2026_12_11_1_account_deletion.sql',
  '2026_12_11_2_account_deletion_audit.sql',
];
for (const file of addons) work += '\n' + read('database/vms/migrations/' + file);
work += `\nINSERT INTO projects(id,name,description,owner,status) VALUES('review-demo-project','مشروع المراجعة التجريبي','بيانات وهمية لتجربة التعديلات فقط.','9901001','active');`;
for (let index = 1; index <= 4; index++) {
  const role = ['owner', 'manager', 'observer', 'member'][index - 1];
  work += `\nINSERT INTO project_members(project_id,membership_number,role) VALUES('review-demo-project',${quote('9901' + String(index).padStart(3, '0'))},${quote(role)});`;
}
work += `\nINSERT INTO tasks(id,project_id,name,description,created_by,status,assigned_to) VALUES('review-demo-task','review-demo-project','تجربة مسار المهمة','أكمل المهمة وأرسل الساعات للمراجعة.','9901001','open','9901003');`;
work += `\nINSERT INTO positions(id,project_id,name,description,seats,status,created_by) VALUES('review-demo-opportunity','review-demo-project','فرصة مراجعة تجريبية','يمكن للحسابات الوهمية تقديم طلب تطوع.',5,'open','9901001');`;
const logs = read('database/logs/main.sql') + '\n' + read('database/logs/migrations/2026_11_29_1_auth_protection.sql');
for (const [name, sql] of [['members', members], ['work', work], ['logs', logs]]) {
  const database = new DatabaseSync(':memory:');
  database.exec(sql);
  database.close();
  writeFileSync(resolve(output, `${name}.sql`), sql + '\n', { mode: 0o600 });
}
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
writeFileSync(resolve(output, 'secrets.json'), JSON.stringify({ JWT_PRIVATE_KEY: privateKey, INTERNAL_SECRET: randomBytes(32).toString('hex') }), { mode: 0o600 });
writeFileSync(resolve(output, 'credentials.json'), JSON.stringify({ admin: '9901001', member: '9901005', password }, null, 2), { mode: 0o600 });
console.log('PASS: three schemas validated in memory; 12 synthetic accounts and independent review secrets generated under ignored .wrangler/review/bootstrap.');
