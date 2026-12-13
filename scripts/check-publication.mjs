import { execFileSync } from 'node:child_process';

const files = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const problems = [];
for (const file of files) {
  if (/(^|\/)(node_modules|\.wrangler|\.playwright-cli|output)(\/|$)|(^|\/)\.dev\.vars$|\.(pem|key|p12|pfx|sqlite3?|db|keystore|jks)$/i.test(file)) {
    problems.push(`${file}: local state or credential file`);
    continue;
  }
  const data = execFileSync('git', ['show', `:${file}`], { maxBuffer: 32 * 1024 * 1024 });
  if (data.includes(0)) continue;
  const text = data.toString('utf8');
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/]{40,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}|\bcfat_[A-Za-z0-9_-]{30,}|\bAKIA[A-Z0-9]{16}\b|\bsk_live_[A-Za-z0-9]{20,}/.test(text)) {
    problems.push(`${file}: possible embedded credential`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`PASS: ${files.length} staged files checked for local state and common credential patterns. This check does not replace review.`);
}
