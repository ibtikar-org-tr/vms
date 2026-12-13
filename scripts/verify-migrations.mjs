import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),backend=resolve(root,'backend');
const dir=resolve(backend,'.wrangler',`migration-review-${Date.now()}`);mkdirSync(dir,{recursive:true});
const localConfig=resolve(backend,'wrangler.offline.jsonc');
const config=JSON.parse(readFileSync(existsSync(localConfig)?localConfig:resolve(backend,'wrangler.offline.example.jsonc'),'utf8'));
config.main=resolve(backend,'src/index.ts');
for(const binding of config.d1_databases){binding.remote=false;binding.migrations_dir=resolve(backend,binding.migrations_dir);if(binding.binding==='MEMBERS_DB')binding.migrations_pattern=binding.migrations_dir.replaceAll('\\','/')+'/**/*.sql';}
const configPath=resolve(dir,'wrangler.json');writeFileSync(configPath,JSON.stringify(config,null,2));
function run(args){const r=spawnSync(process.execPath,[resolve(backend,'node_modules/wrangler/bin/wrangler.js'),...args,'--config',configPath],{cwd:backend,encoding:'utf8',windowsHide:true,env:{...process.env,WRANGLER_SEND_METRICS:'false',CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:'false'}});if(r.status!==0)throw new Error((r.stdout+r.stderr).slice(-4500));return r.stdout;}
for(const binding of config.d1_databases){const args=['d1','migrations','apply',binding.binding,'--local','--persist-to',resolve(dir,'state')];const result=run(args);writeFileSync(resolve(dir,binding.binding+'.log'),result);console.log('PASS fresh migration chain: '+binding.binding);assert.match(run(args),/No migrations to apply/);}
const rows=run(['d1','execute','MEMBERS_DB','--local','--persist-to',resolve(dir,'state'),'--command','PRAGMA table_info(user_skills)']);assert(rows.includes('type'));
console.log('PASS nested member migration discovered; all three migration chains are repeatable. Evidence: '+dir);
