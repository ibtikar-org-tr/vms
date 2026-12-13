import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { prepareReviewMigrations, validateAdditiveSql } from './migrate-review.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = resolve(root, 'backend/.wrangler', `review-schema-test-${Date.now()}`);
mkdirSync(directory, { recursive: true });
const source = JSON.parse(readFileSync(resolve(root, 'backend/wrangler.offline.example.jsonc'), 'utf8'));
source.main = resolve(root, 'backend/src/index.ts');
const { config, activeBindings } = prepareReviewMigrations(source, directory);
const configPath = resolve(directory, 'wrangler.json');
writeFileSync(configPath, JSON.stringify(config));
function run(args, expectedSuccess = true) {
  const result = spawnSync(process.execPath, [resolve(root, 'backend/node_modules/wrangler/bin/wrangler.js'), ...args, '--local', '--persist-to', resolve(directory, 'state'), '--config', configPath], {
    cwd: root, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false' },
  });
  const output = result.stdout + result.stderr;
  assert.equal(result.status === 0, expectedSuccess, output.slice(-3000));
  return output;
}
function query(binding, sql) {
  return JSON.parse(run(['d1', 'execute', binding, '--command', sql, '--json']))[0].results;
}
for (const db of config.d1_databases) {
  const folder = { MEMBERS_DB: 'members', VMS_DB: 'vms', VMS_LOGS_DB: 'logs' }[db.binding];
  let snapshot = readFileSync(resolve(root, `database/${folder}/main.sql`), 'utf8');
  if (db.binding === 'MEMBERS_DB') snapshot = snapshot.split('-- Aggregate sequence metadata;')[0];
  const snapshotFile = resolve(directory, `${folder}.sql`);
  writeFileSync(snapshotFile, snapshot);
  run(['d1', 'execute', db.binding, '--file', snapshotFile]);
  if (db.binding === 'MEMBERS_DB') {
    query(db.binding, "INSERT INTO users(membership_number,email,password_hash,role) VALUES('fixture1','fixture1@example.invalid','fixture-hash','member');");
    assert.equal(query(db.binding, "SELECT name FROM sqlite_master WHERE name='membership_sequence_watermarks'").length, 0);
  }
  query(db.binding, "CREATE TABLE preserved_fixture(id TEXT PRIMARY KEY, value TEXT); INSERT INTO preserved_fixture VALUES('member-a','unchanged'),('member-b','unchanged too');");
  const before = query(db.binding, 'SELECT * FROM preserved_fixture ORDER BY id');
  if (activeBindings.includes(db.binding)) {
    run(['d1', 'migrations', 'apply', db.binding]);
    const history = query(db.binding, 'SELECT name FROM review_schema_migrations ORDER BY id');
    assert(history.length > 0);
    assert.match(run(['d1', 'migrations', 'apply', db.binding]), /No migrations to apply/);
    assert.deepEqual(query(db.binding, 'SELECT name FROM review_schema_migrations ORDER BY id'), history);
  }
  assert.deepEqual(query(db.binding, 'SELECT * FROM preserved_fixture ORDER BY id'), before);
  if (db.binding === 'MEMBERS_DB') {
    assert.equal(query(db.binding, "SELECT name FROM sqlite_master WHERE name='membership_sequence_watermarks'").length, 1);
    assert.deepEqual(query(db.binding, "SELECT membership_number,email,role FROM users WHERE membership_number='fixture1'"), [{membership_number:'fixture1',email:'fixture1@example.invalid',role:'member'}]);
  }
}
// A failure must not record the failed file or leave its partial additions.
const members = config.d1_databases.find(db => db.binding === 'MEMBERS_DB');
writeFileSync(resolve(members.migrations_dir, '99999999_injected_failure.sql'), 'CREATE TABLE rollback_fixture(id TEXT); ALTER TABLE missing_fixture ADD COLUMN value TEXT;');
run(['d1', 'migrations', 'apply', 'MEMBERS_DB'], false);
assert.equal(query('MEMBERS_DB', "SELECT name FROM sqlite_master WHERE name='rollback_fixture'").length, 0);
assert.equal(query('MEMBERS_DB', "SELECT name FROM review_schema_migrations WHERE name='99999999_injected_failure.sql'").length, 0);
for (const sql of ['DROP TABLE users;', 'DELETE FROM users;', 'UPDATE users SET role=1;', 'ALTER TABLE users RENAME TO old_users;', 'INSERT INTO users VALUES(1);']) {
  assert.throws(() => validateAdditiveSql(sql));
}
console.log('PASS additive queue preserves existing rows, skips applied files, rolls back a failed file and rejects destructive statements. Isolated local databases only.');
