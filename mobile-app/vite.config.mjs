import { defineConfig } from '../frontend/node_modules/vite/dist/node/index.js';
import react from '../frontend/node_modules/@vitejs/plugin-react/dist/index.js';
import tailwindcss from '../frontend/node_modules/@tailwindcss/vite/dist/index.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mobileEnvironment } from './scripts/environment.mjs';
import { injectLaunchScreen } from './scripts/launch-html.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const frontend = resolve(here, '../frontend');
const env = mobileEnvironment(process.env);
export default defineConfig({
  root: frontend,
  envDir: here,
  base: '/',
  plugins: [react(), tailwindcss(), {
    name: 'ibtikar-mobile-only',
    enforce: 'pre',
    transform(code, id) {
      if (id.replaceAll('\\', '/').endsWith('/src/api/client.ts')) {
        const notifications = resolve(here, 'src/NativeNotifications.tsx').replaceAll('\\', '/');
        if (!code.includes('export async function logoutRequest() {')) throw new Error('Update the native logout adapter for the changed API client.');
        return `import { unregisterCurrentDevice } from ${JSON.stringify(notifications)};\n` + code.replace('export async function logoutRequest() {', 'export async function logoutRequest() {\n  await unregisterCurrentDevice().catch(() => {});');
      }
      if (!id.replaceAll('\\', '/').endsWith('/src/app/router.tsx')) return;
      const shell = resolve(here, 'src/MobileShell.tsx').replaceAll('\\', '/');
      const transformed = code.replaceAll('\r\n', '\n')
        .replace('const router = createBrowserRouter(\n  [', 'const router = createBrowserRouter(\n  [{ element: <MobileShell />, children: [')
        .replace(/\n  \],\s*\n  \{\s*\n    basename:/, '\n  ]}],\n  {\n    basename:');
      if (!transformed.includes('element: <MobileShell />') || !transformed.includes(']}],')) throw new Error('The upstream router changed. Update the mobile route adapter instead of silently omitting screens.');
      return `import { MobileShell } from ${JSON.stringify(shell)};\n` + transformed;
    },
    transformIndexHtml(html) {
      return injectLaunchScreen(html).replace('width=device-width, initial-scale=1.0', 'width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content')
        .replace('<head>', '<head><meta name="mobile-web-app-capable" content="yes" />');
    },
  }],
  define: {
    global: 'globalThis',
    'import.meta.env.VITE_BASE_PATH': JSON.stringify('/'),
    'import.meta.env.VITE_MEMBER_MS': JSON.stringify(`${env.origin}/ms/membership-app`),
    'import.meta.env.VITE_CHATBOT_MS': JSON.stringify(`${env.origin}/ms/chatbot`),
    'import.meta.env.VITE_MOBILE_LOCAL': JSON.stringify(env.local || !!env.temporary),
    'import.meta.env.VITE_MOBILE_TEMPORARY': JSON.stringify(!!env.temporary),
    'import.meta.env.VITE_MOBILE_WIFI': JSON.stringify(process.env.MOBILE_LOCAL_WIFI === 'true'),
    'import.meta.env.VITE_MOBILE_PUSH_ENABLED': JSON.stringify(process.env.MOBILE_PUSH_ENABLED === 'true'),
  },
  resolve: {
    alias: { '@': resolve(frontend, 'src'), '@components': resolve(frontend, 'src/components'), '@assets': resolve(frontend, 'src/assets'), '@public': resolve(frontend, 'public') },
    dedupe: ['react', 'react-dom', 'react-router-dom', 'lucide-react'],
  },
  server: { fs: { allow: [resolve(here, '..')] }, host: '127.0.0.1', port: 5940, strictPort: true },
  build: { outDir: resolve(here, 'www'), emptyOutDir: true, chunkSizeWarningLimit: 1600 },
});
