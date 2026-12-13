import { readFileSync } from 'node:fs';
const logo=readFileSync(new URL('../../frontend/public/logo-ivory.svg',import.meta.url),'utf8').replace(/<\?xml[^>]+>/,'');
export function injectLaunchScreen(html){
  return html.replace('<head>',`<head>
<script>window.__ibtikarBootStartedAt=performance.now();</script>
<style>
html,body{margin:0;background:#103c34}
#ibtikar-launch-overlay{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#103c34;opacity:1;transition:opacity 150ms ease-out;pointer-events:auto}
#ibtikar-launch-overlay svg{width:min(240px,60vw);height:auto;display:block}
#ibtikar-launch-overlay[data-leaving=true]{opacity:0;pointer-events:none}
@media(prefers-reduced-motion:reduce){#ibtikar-launch-overlay{transition:none}}
</style>`).replace('<body>',`<body><div id="ibtikar-launch-overlay" role="status" aria-label="جارٍ فتح ابتكار">${logo}</div>`);
}
