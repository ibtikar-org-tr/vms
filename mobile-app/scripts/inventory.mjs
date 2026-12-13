import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
async function files(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) result.push(...await files(path)); else result.push(path);
  }
  return result;
}
const pages = (await files(resolve(root, 'frontend/src/pages'))).filter(p => /\.tsx$/.test(p));
const services = [];
for (const file of (await files(resolve(root, 'backend/src/routes'))).filter(p => p.endsWith('.ts'))) {
  const source = await readFile(file, 'utf8');
  for (const match of source.matchAll(/\b\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g)) {
    services.push({ method: match[1].toUpperCase(), path: match[2], source: relative(root, file).replaceAll('\\', '/') });
  }
}
const routes = [];
for (const path of ['frontend/src/app/router.tsx', 'frontend/src/app/dashboard-routes.tsx']) {
  const source = await readFile(resolve(root, path), 'utf8');
  for (const match of source.matchAll(/path:\s*['"]([^'"]+)['"]/g)) routes.push(match[1]);
}
const operations = ['requests', 'notifications', 'hours', 'attendance', 'feedback', 'forms', 'search', 'reports', 'admin'];
routes.push(...operations.map(section => `/operations/${section}`), '/operations/forms/new', '/operations/forms/:id/edit', '/operations/certificate/:token', '/operations/:section/:formId/:action');
const inventory = { generatedAt: new Date().toISOString(), implementation: 'Shared bundled application screens and real local backend; no mock API or duplicate service implementation.', pages: pages.map(p => relative(root, p).replaceAll('\\', '/')), routes: [...new Set(routes)], services };
const out = resolve(root, 'mobile-app/Documentation');
await mkdir(out, { recursive: true });
await writeFile(resolve(out, 'feature-inventory.json'), JSON.stringify(inventory, null, 2));
await writeFile(resolve(out, 'screen-checklist.md'), '# قائمة الشاشات والخدمات\n\nالحالة هنا تعني إدراج الشاشة في الحزمة المشتركة؛ نتائج التشغيل الفعلية منفصلة في تقرير الاختبار.\n\n' + inventory.pages.map(p => `- [x] مضمنة: \`${p}\``).join('\n') + `\n\nعدد مسارات خدمات الخادم المحصورة: ${services.length}۔\n\n` + 'الخادم المحلي يحتفظ بالتنفيذ نفسه والصلاحيات نفسها. لا تُعد الخدمات الخارجية مختبرة لمجرد تضمين شاشاتها.\n');
console.log(JSON.stringify({ pages: pages.length, routes: inventory.routes.length, serviceRoutes: services.length }));
