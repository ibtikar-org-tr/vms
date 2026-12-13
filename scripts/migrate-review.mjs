import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bindings = ['MEMBERS_DB', 'VMS_DB', 'VMS_LOGS_DB'];

// Conservative preflight, not a SQL safety proof. Only reviewed, compatible
// additions belong in this queue; data changes need a separate rollout plan.
export function validateAdditiveSql(sql) {
  const code = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'/g, ' ')
    .replace(/\b(?:BEFORE|AFTER)\s+INSERT\s+ON\b/gi, 'TRIGGER_EVENT');
  assert(!/\b(DROP|DELETE|UPDATE|INSERT|REPLACE|RENAME|PRAGMA|ATTACH|DETACH|VACUUM)\b/i.test(code), 'Automatic review migrations must not delete or rewrite data.');
  assert(!/\bALTER\b(?!\s+TABLE\s+\w+\s+ADD\s+(?:COLUMN\s+)?\w+)/i.test(code), 'Only additive ALTER TABLE is allowed.');
  assert(/\bCREATE\b|\bALTER\s+TABLE\b/i.test(code), 'Expected a schema addition.');
}

export function prepareReviewMigrations(config, directory) {
  const manifest = JSON.parse(readFileSync(resolve(root, 'database/review-migrations.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest).sort(), [...bindings].sort());
  const prepared = structuredClone(config);
  for (const database of prepared.d1_databases) {
    assert(bindings.includes(database.binding));
    const files = manifest[database.binding];
    assert(Array.isArray(files));
    const target = resolve(directory, database.binding);
    mkdirSync(target, { recursive: true });
    const seen = new Set();
    const folder = { MEMBERS_DB: 'members', VMS_DB: 'vms', VMS_LOGS_DB: 'logs' }[database.binding];
    for (const path of files) {
      assert(/^database\/(members|vms|logs)\/migrations\/[\w/.-]+\.sql$/.test(path) && !path.includes('..'), 'Invalid migration path.');
      assert(path.startsWith(`database/${folder}/migrations/`), 'Migration targets the wrong database.');
      const name = path.split('/').at(-1);
      assert(!seen.has(name), 'Duplicate migration name.');
      seen.add(name);
      const sql = readFileSync(resolve(root, path), 'utf8');
      validateAdditiveSql(sql);
      writeFileSync(resolve(target, name), sql);
    }
    database.migrations_dir = target;
    database.migrations_table = 'review_schema_migrations';
    delete database.migrations_pattern;
  }
  assert.deepEqual(prepared.d1_databases.map(db => db.binding).sort(), [...bindings].sort());
  return { config: prepared, activeBindings: bindings.filter(binding => manifest[binding].length) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  assert(['--check', '--remote'].includes(mode), 'Use --check or --remote explicitly.');
  const source = JSON.parse(readFileSync(resolve(root, 'backend/.wrangler/review/wrangler.json'), 'utf8'));
  assert.equal(source.name, 'ibtikar-vms-review');
  assert(source.account_id, 'Explicit review account required.');
  assert(source.d1_databases.every(db => db.database_name.startsWith('ibtikar-vms-review-')), 'Only isolated review databases are allowed.');
  const directory = resolve(root, 'backend/.wrangler/review', `schema-${Date.now()}`);
  const { config, activeBindings } = prepareReviewMigrations(source, directory);
  const configPath = resolve(directory, 'wrangler.json');
  writeFileSync(configPath, JSON.stringify(config, null, 2));
  if (mode === '--check') console.log('PASS additive review migration queue; historical migrations are excluded.');
  else for (const binding of activeBindings) {
    const result = spawnSync(process.execPath, [resolve(root, 'backend/node_modules/wrangler/bin/wrangler.js'), 'd1', 'migrations', 'apply', binding, '--remote', '--config', configPath], {
      cwd: root, stdio: 'inherit', windowsHide: true,
      env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false' },
    });
    if (result.status !== 0) process.exit(result.status || 1);
  }
}
