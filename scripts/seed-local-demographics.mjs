// Synthetic demographic fixtures for the isolated local VMS only.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const backend=resolve(root,'backend');
const config=JSON.parse(readFileSync(resolve(backend,'wrangler.offline.jsonc'),'utf8'));
assert.equal(config.name,'ibtikar-vms-local-only');
assert(config.d1_databases.every(db=>db.remote===false&&db.database_name.endsWith('-local')));
assert.equal(config.vars.MEMBERSHIP_NUMBER_PREFIX,'9901');
const folder=resolve(backend,'.wrangler/local-demographics');mkdirSync(folder,{recursive:true});
const wrangler=resolve(backend,'node_modules/wrangler/bin/wrangler.js');
function run(args){const p=spawnSync(process.execPath,[wrangler,...args,'--config','wrangler.offline.jsonc'],{cwd:backend,encoding:'utf8',windowsHide:true,env:{...process.env,WRANGLER_SEND_METRICS:'false',CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:'false',WRANGLER_LOG_PATH:resolve(folder,'wrangler.log')}});if(p.status!==0)throw Error((p.stderr||p.stdout).slice(-1500));return p.stdout;}
const quote=s=>`'${s.replaceAll("'","''")}'`;
const places=[['TR','Istanbul'],['TR','Ankara'],['SY','Damascus'],['SY','Aleppo'],['JO','Amman'],['EG','Cairo'],['LB','Beirut'],['DE','Berlin'],['SA','Riyadh'],['CA','Toronto']];
const ages=[17,18,19,20,21,21,22,22,23,23,24,24,25,26,27,28,29,30,32,34,37,42,48,55];
let sql='';
// Leave the first twelve interactive demo accounts and every edited profile untouched.
for(let i=13;i<=1800;i++){
  const member='9901'+String(i).padStart(3,'0');
  const age=ages[(i*7)%ages.length];
  const dob=`${2026-age}-${String((i%10)+1).padStart(2,'0')}-${String((i%27)+1).padStart(2,'0')}`;
  const [country,city]=places[(i*3)%places.length];
  sql+=`UPDATE user_info SET sex=${quote(i%20<11?'male':'female')},date_of_birth=${quote(dob)},country=${quote(country)},city=${quote(city)} WHERE membership_number=${quote(member)} AND en_name=${quote('Local Demo Member '+i)} AND ar_name=${quote('عضو تجريبي '+i)} AND telegram_id=${quote('-local-'+i)} AND biography='بيانات وهمية للتجربة المحلية فقط' AND country='TR' AND city='Local demo' AND sex IS NULL AND date_of_birth IS NULL AND updated_at=created_at AND EXISTS(SELECT 1 FROM users u WHERE u.membership_number=user_info.membership_number AND u.email=${quote('member'+i+'@example.invalid')});\n`;
}
const file=resolve(folder,'seed.sql');writeFileSync(file,sql);
run(['d1','execute','MEMBERS_DB','--local','--persist-to','.wrangler/state','--file',file,'--json']);
// Refresh only the derived local cache; no audit records or profile balances change.
run(['d1','execute','VMS_LOGS_DB','--local','--persist-to','.wrangler/state','--command',"UPDATE stats SET updated_at='2000-01-01' WHERE key='member_stats'",'--json']);
const summary=JSON.parse(run(['d1','execute','MEMBERS_DB','--local','--persist-to','.wrangler/state','--command',"SELECT COUNT(*) members,COUNT(date_of_birth) with_birth_date,COUNT(DISTINCT country) countries,SUM(sex='male') male,SUM(sex='female') female FROM user_info WHERE membership_number LIKE '9901%'",'--json']));
console.log(JSON.stringify(summary[0].results));
