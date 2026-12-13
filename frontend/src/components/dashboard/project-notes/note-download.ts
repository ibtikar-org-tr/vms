import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import { ORGANIZATION_NAME, SITE_NAME } from '../../../seo/config'
import { htmlToMarkdown, markdownToHtml } from './note-markdown'

/** Career-inspired export palette, adapted to VMS blue. */
const PDF_BRAND = '#0075de'
const PDF_INK = '#0f172a'
const PDF_BODY = '#334155'
const PDF_MUTED = '#64748b'
const PDF_FAINT = '#94a3b8'
const PDF_LINE = '#e2e8f0'
const PDF_SOFT = '#f8fafc'
const PDF_PAGE_WIDTH_PX = 794

function resolvePublicAssetUrl(path: string) {
  const normalized = path.startsWith('/') ? path : `/${path}`
  if (typeof window === 'undefined') {
    return normalized
  }

  return new URL(normalized, window.location.origin).toString()
}

export type NoteDownloadFormat = 'markdown' | 'html' | 'txt' | 'pdf'

export interface NoteDownloadMeta {
  title: string
  projectName: string
  projectId: string
  siteName?: string
  contentType: 'html' | 'markdown'
}

const FORMAT_META: Record<
  NoteDownloadFormat,
  { extension: string; mimeType: string; label: string }
> = {
  markdown: { extension: 'md', mimeType: 'text/markdown;charset=utf-8', label: 'Markdown' },
  html: { extension: 'html', mimeType: 'text/html;charset=utf-8', label: 'HTML' },
  txt: { extension: 'txt', mimeType: 'text/plain;charset=utf-8', label: 'نص عادي' },
  pdf: { extension: 'pdf', mimeType: 'application/pdf', label: 'PDF' },
}

export const NOTE_DOWNLOAD_FORMATS = (Object.keys(FORMAT_META) as NoteDownloadFormat[]).map(
  (format) => ({
    format,
    ...FORMAT_META[format],
  }),
)

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Export metadata date as YYYY.MM.DD */
export function formatExportedAt(date: Date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}.${month}.${day}`
}

const LATIN_RUN_RE =
  /[A-Za-z][A-Za-z0-9+@#%&'’".,:;!?/\\()[\]_-]*(?:\s+[A-Za-z][A-Za-z0-9+@#%&'’".,:;!?/\\()[\]_-]*)*/g

/** Wrap Latin runs so English stays LTR inside RTL note content. */
function decorateLatinRunsInText(text: string) {
  LATIN_RUN_RE.lastIndex = 0
  if (!LATIN_RUN_RE.test(text)) {
    return null
  }

  LATIN_RUN_RE.lastIndex = 0
  const frag = document.createDocumentFragment()
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = LATIN_RUN_RE.exec(text))) {
    if (match.index > lastIndex) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)))
    }

    const span = document.createElement('span')
    span.className = 'ltr'
    span.dir = 'ltr'
    span.textContent = match[0]
    frag.appendChild(span)
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    frag.appendChild(document.createTextNode(text.slice(lastIndex)))
  }

  return frag
}

function decorateBidiHtml(html: string) {
  if (typeof document === 'undefined' || !html.trim()) {
    return html
  }

  const template = document.createElement('template')
  template.innerHTML = html
  const skipTags = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'KBD', 'SAMP'])

  const visit = (node: Node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement
      if (skipTags.has(el.tagName) || el.classList.contains('ltr') || el.classList.contains('rtl')) {
        return
      }
      Array.from(el.childNodes).forEach(visit)
      return
    }

    if (node.nodeType !== Node.TEXT_NODE) {
      return
    }

    const text = node.textContent ?? ''
    if (!/[A-Za-z]/.test(text)) {
      return
    }

    const decorated = decorateLatinRunsInText(text)
    if (decorated) {
      node.parentNode?.replaceChild(decorated, node)
    }
  }

  Array.from(template.content.childNodes).forEach(visit)
  const holder = document.createElement('div')
  holder.appendChild(template.content)
  return holder.innerHTML
}

function decoratePlainTextAsHtml(text: string) {
  const escaped = escapeHtml(text)
  return decorateBidiHtml(escaped)
}

function stripHtmlToText(html: string) {
  if (typeof document !== 'undefined') {
    const container = document.createElement('div')
    container.innerHTML = html
    return (container.textContent || container.innerText || '').replace(/\n{3,}/g, '\n\n').trim()
  }

  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/(div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function sanitizeFilenamePart(value: string) {
  const cleaned = value
    .trim()
    // eslint-disable-next-line no-control-regex -- Exported filenames must not contain control characters.
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
    .trim()

  return cleaned || 'note'
}

export function buildNoteDownloadFilename(meta: NoteDownloadMeta, format: NoteDownloadFormat) {
  const projectPart = sanitizeFilenamePart(meta.projectName)
  const titlePart = sanitizeFilenamePart(meta.title)
  return `${projectPart} - ${titlePart}.${FORMAT_META[format].extension}`
}

function resolveBodies(content: string, contentType: 'html' | 'markdown') {
  const raw = content ?? ''

  if (contentType === 'markdown') {
    const markdown = raw.replace(/\r\n/g, '\n').trim()
    const html = markdownToHtml(markdown)
    const text = stripHtmlToText(html)
    return { markdown, html, text }
  }

  const html = raw.trim() || '<p></p>'
  const markdown = htmlToMarkdown(html)
  const text = stripHtmlToText(html)
  return { markdown, html, text }
}

function buildSharedStyles() {
  const fontRegular = escapeHtml(resolvePublicAssetUrl('/fonts/Tajawal-Regular.ttf'))
  const fontBold = escapeHtml(resolvePublicAssetUrl('/fonts/Tajawal-Bold.ttf'))

  return `
    @font-face {
      font-family: 'Tajawal';
      src: url('${fontRegular}') format('truetype');
      font-weight: 400;
      font-style: normal;
      font-display: block;
    }
    @font-face {
      font-family: 'Tajawal';
      src: url('${fontBold}') format('truetype');
      font-weight: 700;
      font-style: normal;
      font-display: block;
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    body {
      width: ${PDF_PAGE_WIDTH_PX}px;
      padding: 0;
      font-family: 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.55;
      color: ${PDF_INK};
      direction: rtl;
      text-align: right;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
      letter-spacing: 0;
      word-spacing: normal;
      font-kerning: none;
      font-feature-settings: 'kern' 0, 'liga' 0;
    }

    .ltr {
      direction: ltr !important;
      unicode-bidi: isolate;
      text-align: left;
      display: inline;
      letter-spacing: 0;
      word-spacing: normal;
    }
    .rtl {
      direction: rtl !important;
      unicode-bidi: isolate;
      text-align: right;
      display: inline;
      letter-spacing: 0;
      word-spacing: normal;
    }
    .sep {
      margin-inline: 6px;
      color: ${PDF_FAINT};
      unicode-bidi: isolate;
    }

    .brand-bar {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: flex-start;
      gap: 12px;
      padding: 8px 0 12px;
      border-bottom: 1px solid ${PDF_LINE};
      background: #ffffff;
    }
    .brand-left {
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .brand-logo {
      width: 28px;
      height: 28px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .brand-text { min-width: 0; }
    .brand-title {
      font-size: 10.5pt;
      font-weight: 700;
      color: ${PDF_BRAND};
      line-height: 1.35;
      letter-spacing: 0;
      word-spacing: normal;
    }
    .brand-sub {
      margin-top: 3px;
      font-size: 8pt;
      color: ${PDF_MUTED};
      line-height: 1.4;
      letter-spacing: 0;
      word-spacing: normal;
    }
    .doc-header {
      margin: 0 0 18px;
      padding: 0 0 14px;
      border-bottom: 1.5px solid ${PDF_BRAND};
    }
    .doc-label {
      margin: 0 0 8px;
      font-size: 8pt;
      font-weight: 700;
      color: ${PDF_BRAND};
      line-height: 1.4;
      letter-spacing: 0;
      word-spacing: normal;
    }
    .doc-title {
      margin: 0 0 18px;
      padding-inline: 2px;
      font-size: 20pt;
      font-weight: 700;
      line-height: 1.4;
      color: ${PDF_INK};
      letter-spacing: 0 !important;
      word-spacing: normal !important;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .meta {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 12px 14px;
      border: 1px solid ${PDF_LINE};
      border-radius: 10px;
      background: ${PDF_SOFT};
    }
    .meta-row {
      display: grid;
      grid-template-columns: 7.5rem 1fr;
      gap: 6px 12px;
      align-items: center;
      min-height: 1.4em;
    }
    .meta-row:first-child,
    .meta-row:last-child {
      margin: 0;
    }
    .meta dt {
      margin: 0;
      padding: 0;
      font-size: 9pt;
      font-weight: 700;
      line-height: 1.4;
      color: ${PDF_BRAND};
    }
    .meta dd {
      margin: 0;
      padding: 0;
      font-size: 9.5pt;
      line-height: 1.4;
      color: ${PDF_MUTED};
      overflow-wrap: anywhere;
    }

    .note-body {
      color: ${PDF_BODY};
      font-size: 10.5pt;
      line-height: 1.65;
      letter-spacing: 0;
      word-spacing: normal;
    }
    .note-body > *:first-child { margin-top: 0; }
    .note-body > *:last-child { margin-bottom: 0; }
    .note-body :is(h1, h2, h3) {
      color: ${PDF_BRAND};
      font-weight: 700;
      line-height: 1.45;
      border-bottom: 0.8px solid ${PDF_LINE};
      padding-bottom: 10px;
      margin: 22px 0 16px;
      letter-spacing: 0 !important;
      word-spacing: normal !important;
      font-kerning: none;
      font-feature-settings: 'kern' 0, 'liga' 0;
      overflow-wrap: anywhere;
    }
    .note-body h1 { font-size: 16pt; }
    .note-body h2 { font-size: 13.5pt; }
    .note-body h3 { font-size: 12pt; }
    .note-body p { margin: 0 0 10px; }
    .note-body ul,
    .note-body ol {
      margin: 0 0 12px;
      padding-inline-start: 1.4rem;
    }
    .note-body li { margin: 4px 0; }
    .note-body blockquote {
      margin: 12px 0;
      padding: 8px 12px;
      border-inline-start: 3px solid ${PDF_BRAND};
      background: ${PDF_SOFT};
      color: ${PDF_MUTED};
      border-radius: 0 8px 8px 0;
    }
    .note-body a { color: ${PDF_BRAND}; text-decoration: underline; }
    .note-body code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.92em;
      background: ${PDF_SOFT};
      border: 1px solid ${PDF_LINE};
      border-radius: 4px;
      padding: 0 4px;
    }
    .note-body pre {
      margin: 12px 0;
      padding: 12px;
      overflow-x: auto;
      background: ${PDF_SOFT};
      border: 1px solid ${PDF_LINE};
      border-radius: 8px;
      white-space: pre-wrap;
    }
    .note-body pre code {
      border: 0;
      background: transparent;
      padding: 0;
    }
    .note-body hr {
      border: 0;
      border-top: 1px solid ${PDF_LINE};
      margin: 18px 0;
    }
    .note-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 9.5pt;
    }
    .note-body th,
    .note-body td {
      border: 1px solid ${PDF_LINE};
      padding: 6px 8px;
      text-align: right;
    }
    .note-body th {
      background: ${PDF_SOFT};
      color: ${PDF_INK};
      font-weight: 700;
    }

    .pdf-footer {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 0 4px;
      border-top: 1px solid ${PDF_LINE};
      background: #ffffff;
      font-size: 8pt;
      color: ${PDF_FAINT};
      line-height: 1.4;
    }
    .pdf-footer-meta {
      min-width: 0;
      flex: 1;
      text-align: right;
    }
    .pdf-footer-page {
      flex-shrink: 0;
      direction: ltr;
      unicode-bidi: isolate;
      text-align: left;
      font-variant-numeric: tabular-nums;
      color: ${PDF_MUTED};
    }
  `
}

function buildBrandBarHtml(siteName: string) {
  const site = decoratePlainTextAsHtml(siteName)
  const organization = escapeHtml(ORGANIZATION_NAME)
  const logoUrl = escapeHtml(resolvePublicAssetUrl('/square_logo.svg'))

  return `
  <header class="brand-bar">
    <div class="brand-left">
      <img class="brand-logo" src="${logoUrl}" alt="" width="28" height="28" />
      <div class="brand-text">
        <div class="brand-title">${site}</div>
        <div class="brand-sub">
          <span class="rtl">${organization}</span><span class="sep">·</span><span class="ltr" dir="ltr">Project Note</span>
        </div>
      </div>
    </div>
  </header>
`
}

function buildDocAndBodyHtml(
  meta: NoteDownloadMeta,
  bodyHtml: string,
  exportedAt: string,
  siteName: string,
) {
  const title = decoratePlainTextAsHtml(meta.title)
  const projectName = decoratePlainTextAsHtml(meta.projectName)
  const projectId = escapeHtml(meta.projectId)
  const site = decoratePlainTextAsHtml(siteName)
  const exported = escapeHtml(exportedAt)
  const decoratedBody = decorateBidiHtml(bodyHtml)

  return `
  <header class="doc-header">
    <p class="doc-label">
      <span class="rtl">مذكرة مشروع</span><span class="sep">/</span><span class="ltr" dir="ltr">Project Note</span>
    </p>
    <h1 class="doc-title">${title}</h1>
    <dl class="meta">
      <div class="meta-row">
        <dt>الموقع</dt>
        <dd>${site}</dd>
      </div>
      <div class="meta-row">
        <dt>المشروع</dt>
        <dd>${projectName}</dd>
      </div>
      <div class="meta-row">
        <dt>معرّف المشروع</dt>
        <dd><span class="ltr" dir="ltr">${projectId}</span></dd>
      </div>
      <div class="meta-row">
        <dt>تاريخ التصدير</dt>
        <dd><span class="ltr" dir="ltr">${exported}</span></dd>
      </div>
    </dl>
  </header>

  <main class="note-body">
${decoratedBody}
  </main>
`
}

function buildFooterHtml(
  meta: NoteDownloadMeta,
  siteName: string,
  pageNumber?: number,
  totalPages?: number,
) {
  const projectName = decoratePlainTextAsHtml(meta.projectName)
  const site = decoratePlainTextAsHtml(siteName)
  const pageLabel =
    pageNumber && totalPages
      ? `<span class="pdf-footer-page">${pageNumber} / ${totalPages}</span>`
      : `<span class="pdf-footer-page"></span>`

  return `
  <footer class="pdf-footer">
    <div class="pdf-footer-meta">
      <span class="rtl">مذكرة مشروع</span>
      <span class="sep"> · </span>
      <span>${site}</span>
      <span class="sep"> · </span>
      <span>${projectName}</span>
    </div>
    ${pageLabel}
  </footer>
`
}

function wrapHtmlDocument(title: string, bodyInnerHtml: string, extraBodyStyle = '') {
  const safeTitle = escapeHtml(title)
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>${buildSharedStyles()}
    html, body {
      height: auto !important;
      min-height: 0 !important;
      overflow: visible !important;
    }
    body { ${extraBodyStyle} }
    #pdf-root {
      display: block;
      width: ${PDF_PAGE_WIDTH_PX}px;
      height: auto;
      min-height: 0;
      padding-left: 12px;
      padding-right: 16px;
      box-sizing: border-box;
    }
  </style>
</head>
<body>
  <div id="pdf-root">
${bodyInnerHtml}
  </div>
</body>
</html>`
}

function buildHtmlDocumentBody(
  meta: NoteDownloadMeta,
  bodyHtml: string,
  exportedAt: string,
  siteName: string,
) {
  return `
${buildBrandBarHtml(siteName)}
${buildDocAndBodyHtml(meta, bodyHtml, exportedAt, siteName)}
${buildFooterHtml(meta, siteName)}
`
}

function buildHtmlFile(meta: NoteDownloadMeta, bodyHtml: string, exportedAt: string, siteName: string) {
  const title = escapeHtml(meta.title)
  const projectName = escapeHtml(meta.projectName)
  const projectId = escapeHtml(meta.projectId)
  const site = escapeHtml(siteName)
  const exported = escapeHtml(exportedAt)

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <meta name="project-name" content="${projectName}" />
  <meta name="project-id" content="${projectId}" />
  <meta name="site-name" content="${site}" />
  <meta name="exported-at" content="${exported}" />
  <style>${buildSharedStyles()}
    body { padding: 36px 52px 48px; }
    #pdf-root { padding-left: 0; padding-right: 0; }
    .brand-bar { margin-bottom: 18px; }
    .pdf-footer { margin-top: 28px; }
  </style>
</head>
<body>
${buildHtmlDocumentBody(meta, bodyHtml, exportedAt, siteName)}
</body>
</html>`
}

function buildMarkdownFile(meta: NoteDownloadMeta, body: string, exportedAt: string, siteName: string) {
  return [
    `# ${meta.title}`,
    '',
    `**الموقع:** ${siteName}`,
    '',
    `**المشروع:** ${meta.projectName}`,
    '',
    `**معرّف المشروع:** \`${meta.projectId}\``,
    '',
    `**تاريخ التصدير:** ${exportedAt}`,
    '',
    body,
    '',
  ].join('\n')
}

function buildTextFile(meta: NoteDownloadMeta, body: string, exportedAt: string, siteName: string) {
  return [
    `العنوان: ${meta.title}`,
    `الموقع: ${siteName}`,
    `المشروع: ${meta.projectName}`,
    `معرّف المشروع: ${meta.projectId}`,
    `تاريخ التصدير: ${exportedAt}`,
    '',
    body,
    '',
  ].join('\n')
}

export function buildNoteDownloadContent(
  meta: NoteDownloadMeta,
  content: string,
  format: Exclude<NoteDownloadFormat, 'pdf'>,
) {
  const siteName = meta.siteName?.trim() || SITE_NAME
  const exportedAt = formatExportedAt()
  const bodies = resolveBodies(content, meta.contentType)

  switch (format) {
    case 'markdown':
      return buildMarkdownFile(meta, bodies.markdown, exportedAt, siteName)
    case 'html':
      return buildHtmlFile(meta, bodies.html, exportedAt, siteName)
    case 'txt':
      return buildTextFile(meta, bodies.text, exportedAt, siteName)
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

function waitForNextPaint() {
  return new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve())
    })
  })
}

function loadIframeDocument(html: string, heightPx = 80) {
  return new Promise<HTMLIFrameElement>((resolve, reject) => {
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    // Start short so scrollHeight reflects content, not a full A4 frame.
    iframe.style.cssText = `position:fixed;left:0;top:0;width:${PDF_PAGE_WIDTH_PX}px;height:${heightPx}px;border:0;opacity:1;pointer-events:none;z-index:2147483646;background:#fff;`

    const onError = () => {
      cleanup()
      reject(new Error('Failed to load PDF preview frame'))
    }

    const cleanup = () => {
      iframe.removeEventListener('load', onLoad)
      iframe.removeEventListener('error', onError)
    }

    const onLoad = () => {
      cleanup()
      resolve(iframe)
    }

    iframe.addEventListener('load', onLoad)
    iframe.addEventListener('error', onError)
    document.body.appendChild(iframe)

    const doc = iframe.contentDocument
    if (!doc) {
      cleanup()
      iframe.remove()
      reject(new Error('PDF preview frame is unavailable'))
      return
    }

    doc.open()
    doc.write(html)
    doc.close()
  })
}

async function waitForDocumentAssets(doc: Document) {
  const fontReady =
    'fonts' in doc && doc.fonts ? doc.fonts.ready.catch(() => undefined) : Promise.resolve()

  const images = Array.from(doc.images ?? [])
  await Promise.all([
    fontReady,
    ...images.map((image) =>
      image.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            image.addEventListener('load', () => resolve(), { once: true })
            image.addEventListener('error', () => resolve(), { once: true })
          }),
    ),
  ])
}

function measurePdfRootHeight(doc: Document) {
  const root = doc.getElementById('pdf-root') ?? doc.body
  const rect = root.getBoundingClientRect()
  const measured = Math.ceil(
    Math.max(rect.height, root.scrollHeight, (root as HTMLElement).offsetHeight, 1),
  )
  return Math.max(measured, 1)
}

const PDF_CAPTURE_SCALE = 2

interface PdfLineBox {
  top: number
  bottom: number
}

/** CSS-pixel line boxes relative to root — used to avoid cutting through a visual line. */
function collectLineBoxesCss(root: HTMLElement): PdfLineBox[] {
  const rootRect = root.getBoundingClientRect()
  const lines: PdfLineBox[] = []
  const seen = new Set<string>()

  const pushLine = (topCss: number, bottomCss: number) => {
    if (!(bottomCss > topCss + 1)) {
      return
    }
    const top = Math.round(topCss)
    const bottom = Math.round(bottomCss)
    const key = `${top}:${bottom}`
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    lines.push({ top, bottom })
  }

  // Block boxes (title/meta/sections) — safe to break before/after.
  for (const el of root.querySelectorAll(
    '.doc-header, .meta, .meta-row, .note-body > *, .note-body li, .note-body tr, .note-body hr',
  )) {
    const rect = el.getBoundingClientRect()
    pushLine(rect.top - rootRect.top, rect.bottom - rootRect.top)
  }

  // Actual text line boxes (this is what fixes mid-line page splits).
  const ownerDoc = root.ownerDocument
  const walker = ownerDoc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let textNode = walker.nextNode()
  while (textNode) {
    const value = textNode.textContent ?? ''
    if (value.trim()) {
      const range = ownerDoc.createRange()
      range.selectNodeContents(textNode)
      const rects = range.getClientRects()
      for (let i = 0; i < rects.length; i += 1) {
        const rect = rects.item(i)
        if (!rect || rect.height < 1 || rect.width < 1) {
          continue
        }
        pushLine(rect.top - rootRect.top, rect.bottom - rootRect.top)
      }
      range.detach?.()
    }
    textNode = walker.nextNode()
  }

  return lines.sort((a, b) => a.top - b.top || a.bottom - b.bottom)
}

function scaleLineBoxes(lines: PdfLineBox[], scaleY: number, canvasHeight: number): PdfLineBox[] {
  return lines
    .map((line) => ({
      top: Math.max(0, Math.min(canvasHeight, Math.round(line.top * scaleY))),
      bottom: Math.max(0, Math.min(canvasHeight, Math.round(line.bottom * scaleY))),
    }))
    .filter((line) => line.bottom > line.top)
}

/** Find a white/gap row between ink bands near the preferred cut. */
function findInterLineGap(canvas: HTMLCanvasElement, preferredY: number, minY: number, maxY: number) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return preferredY
  }

  const width = canvas.width
  const sampleWidth = Math.min(width, 700)
  const x0 = Math.floor((width - sampleWidth) / 2)
  const threshold = Math.max(3, Math.floor(sampleWidth * 0.01))

  const rowHasInk = (y: number) => {
    const clamped = Math.max(0, Math.min(canvas.height - 1, Math.round(y)))
    const data = ctx.getImageData(x0, clamped, sampleWidth, 1).data
    let ink = 0
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i] ?? 255
      const g = data[i + 1] ?? 255
      const b = data[i + 2] ?? 255
      if (r < 248 || g < 248 || b < 248) {
        ink += 1
        if (ink >= threshold) {
          return true
        }
      }
    }
    return false
  }

  const start = Math.max(minY, Math.min(preferredY, maxY))

  // Walk upward: first transition from ink → gap, then keep going through the gap
  // and stop at the top of that gap (so the incomplete line moves to the next page).
  let y = start
  while (y > minY && !rowHasInk(y)) {
    y -= 1
  }
  while (y > minY && rowHasInk(y)) {
    y -= 1
  }
  // y is now in a gap (or minY). Move to the bottom edge of this gap / top of next ink.
  let gapY = y
  while (gapY > minY && !rowHasInk(gapY)) {
    gapY -= 1
  }
  const candidate = Math.min(start, Math.max(minY + 1, gapY + 1))
  return candidate
}

/**
 * Choose a cut Y so we never bisect a line box:
 * if the ideal cut lands inside a line, break at that line's top (whole line goes to next page).
 */
function choosePageBreakY(
  idealEnd: number,
  contentHeight: number,
  minY: number,
  lines: PdfLineBox[],
  canvas: HTMLCanvasElement,
) {
  if (idealEnd >= contentHeight - 1) {
    return contentHeight
  }

  const minAdvance = Math.max(24, Math.floor((idealEnd - minY) * 0.12))
  const earliest = minY + minAdvance

  // Ideal cut goes through a line → move that whole line to the next page.
  const pierced = lines.find((line) => line.top < idealEnd && line.bottom > idealEnd)
  if (pierced && pierced.top > earliest) {
    return pierced.top
  }

  // Otherwise end the page after the last line that fully fits.
  let lastFull: PdfLineBox | null = null
  for (const line of lines) {
    if (line.top >= earliest && line.bottom <= idealEnd) {
      lastFull = line
    }
  }

  if (lastFull) {
    const full = lastFull
    const following = lines.find((line) => line.top >= full.bottom - 1 && line.top > full.top)
    if (following) {
      return following.top
    }
    return Math.min(idealEnd, full.bottom)
  }

  const gap = findInterLineGap(canvas, idealEnd, earliest, idealEnd)
  return gap > minY ? gap : idealEnd
}

function planContentPageSlices(
  contentHeight: number,
  windowPx: number,
  lines: PdfLineBox[],
  canvas: HTMLCanvasElement,
) {
  const slices: Array<{ sourceY: number; sourceHeight: number }> = []
  let y = 0

  while (y < contentHeight - 1) {
    const idealEnd = Math.min(y + windowPx, contentHeight)
    let end =
      idealEnd >= contentHeight
        ? contentHeight
        : choosePageBreakY(idealEnd, contentHeight, y, lines, canvas)

    // Hard guarantee: never stall pagination.
    if (end <= y) {
      end = Math.min(contentHeight, y + Math.max(1, windowPx))
    }

    slices.push({ sourceY: y, sourceHeight: end - y })
    y = end

    if (slices.length > 200) {
      throw new Error('PDF page count looks invalid. Try exporting again.')
    }
  }

  return slices.length > 0 ? slices : [{ sourceY: 0, sourceHeight: Math.max(1, contentHeight) }]
}

async function renderHtmlToCanvas(html: string, options?: { collectBreaks?: boolean }) {
  const iframe = await loadIframeDocument(html, 80)
  const doc = iframe.contentDocument

  try {
    if (!doc?.body) {
      throw new Error('PDF source document was empty')
    }

    await waitForDocumentAssets(doc)
    await waitForNextPaint()
    await new Promise((resolve) => window.setTimeout(resolve, 120))

    // Shrink-wrap to actual content height (avoids capturing a full blank A4 page).
    doc.documentElement.style.height = 'auto'
    doc.body.style.height = 'auto'

    const root = (doc.getElementById('pdf-root') ?? doc.body) as HTMLElement
    // Extra bottom room so descenders / last line aren't clipped by html2canvas.
    root.style.paddingBottom = '36px'

    let contentHeight = measurePdfRootHeight(doc)
    iframe.style.height = `${contentHeight + 8}px`
    await waitForNextPaint()
    contentHeight = measurePdfRootHeight(doc)
    iframe.style.height = `${contentHeight + 8}px`

    const lineBoxesCss = options?.collectBreaks ? collectLineBoxesCss(root) : []
    const layoutHeight = Math.max(contentHeight, Math.ceil(root.getBoundingClientRect().height))
    // Use a buffer — a tight height clips the final line/descenders.
    const captureHeight = layoutHeight + 8

    const canvas = await html2canvas(root, {
      scale: PDF_CAPTURE_SCALE,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      imageTimeout: 1500,
      windowWidth: PDF_PAGE_WIDTH_PX,
      width: PDF_PAGE_WIDTH_PX,
      height: captureHeight,
      scrollX: 0,
      scrollY: 0,
      onclone: (clonedDoc, element) => {
        element.style.width = `${PDF_PAGE_WIDTH_PX}px`
        element.style.height = 'auto'
        element.style.margin = '0'
        element.style.paddingBottom = '36px'
        element.style.background = '#ffffff'
        element.style.color = PDF_INK
        const clonedHtml = clonedDoc.documentElement
        const clonedBody = clonedDoc.body
        clonedHtml.style.height = 'auto'
        clonedBody.style.height = 'auto'
      },
    })

    if (!canvas.width || !canvas.height) {
      throw new Error('PDF canvas was empty')
    }

    // Map DOM line boxes into the captured canvas coordinate space.
    const scaleY = canvas.height / Math.max(captureHeight, 1)
    const lines = scaleLineBoxes(lineBoxesCss, scaleY, canvas.height)

    return { canvas, lines }
  } finally {
    iframe.remove()
  }
}

async function downloadNotePdf(meta: NoteDownloadMeta, content: string) {
  const siteName = meta.siteName?.trim() || SITE_NAME
  const exportedAt = formatExportedAt()
  const bodies = resolveBodies(content, meta.contentType)
  const filename = buildNoteDownloadFilename(meta, 'pdf')

  const headerHtml = wrapHtmlDocument(
    meta.title,
    buildBrandBarHtml(siteName),
    'padding-top: 8px; padding-bottom: 0;',
  )
  const contentHtml = wrapHtmlDocument(
    meta.title,
    buildDocAndBodyHtml(meta, bodies.html, exportedAt, siteName),
    'padding-top: 16px; padding-bottom: 28px;',
  )

  const footerProbeHtml = wrapHtmlDocument(
    meta.title,
    buildFooterHtml(meta, siteName, 1, 1),
    'padding-top: 0; padding-bottom: 0;',
  )

  const [headerCapture, contentCapture, footerProbeCapture] = await Promise.all([
    renderHtmlToCanvas(headerHtml),
    renderHtmlToCanvas(contentHtml, { collectBreaks: true }),
    renderHtmlToCanvas(footerProbeHtml),
  ])

  const headerCanvas = headerCapture.canvas
  const contentCanvas = contentCapture.canvas
  const footerProbeCanvas = footerProbeCapture.canvas

  const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()

  // Extra horizontal inset so RTL titles/glyphs are not clipped on the right edge.
  const marginX = 52
  const marginTop = 28
  const marginBottom = 32
  const gapAfterHeader = 12
  const gapBeforeFooter = 10
  const minContentWindow = 160

  const headerWidth = pageWidth - marginX * 2
  let headerHeight = (headerCanvas.height * headerWidth) / headerCanvas.width
  const contentWidth = pageWidth - marginX * 2
  const contentFullHeight = (contentCanvas.height * contentWidth) / contentCanvas.width
  const footerWidth = pageWidth - marginX * 2
  let footerHeight = (footerProbeCanvas.height * footerWidth) / footerProbeCanvas.width

  // Guard against oversized chrome (bad capture used to leave ~1pt of content → thousands of pages).
  const maxChrome =
    pageHeight - marginTop - marginBottom - minContentWindow - gapAfterHeader - gapBeforeFooter
  if (headerHeight + footerHeight > maxChrome) {
    const scale = maxChrome / Math.max(headerHeight + footerHeight, 1)
    headerHeight *= scale
    footerHeight *= scale
  }

  // Keep a little slack so the last content line never sits under the footer.
  const contentWindowHeight = Math.max(
    minContentWindow,
    pageHeight -
      marginTop -
      headerHeight -
      gapAfterHeader -
      gapBeforeFooter -
      footerHeight -
      marginBottom -
      14,
  )

  const pxPerPt = contentCanvas.height / Math.max(contentFullHeight, 1)
  const windowPx = Math.max(1, Math.floor(contentWindowHeight * pxPerPt))
  const pageSlices = planContentPageSlices(
    contentCanvas.height,
    windowPx,
    contentCapture.lines,
    contentCanvas,
  )

  const headerData = headerCanvas.toDataURL('image/png')
  const contentBottomLimit = pageHeight - marginBottom - footerHeight - gapBeforeFooter

  // If any planned slice would draw under the footer, split the overflow onto the next page.
  const fittedSlices: Array<{ sourceY: number; sourceHeight: number }> = []
  for (const slice of pageSlices) {
    let sourceY = slice.sourceY
    let remaining = slice.sourceHeight

    while (remaining > 0) {
      const naturalDrawHeight = (remaining * contentWidth) / contentCanvas.width
      const contentTop = marginTop + headerHeight + gapAfterHeader
      if (contentTop + naturalDrawHeight <= contentBottomLimit + 0.5) {
        fittedSlices.push({ sourceY, sourceHeight: remaining })
        break
      }

      const allowedDrawHeight = Math.max(1, contentBottomLimit - contentTop)
      const allowedSourceHeight = Math.max(
        1,
        Math.floor((allowedDrawHeight * contentCanvas.width) / contentWidth),
      )
      const idealEnd = sourceY + Math.min(remaining, allowedSourceHeight)
      const snappedEnd = choosePageBreakY(
        idealEnd,
        sourceY + remaining,
        sourceY,
        contentCapture.lines,
        contentCanvas,
      )
      let take = Math.max(1, Math.min(remaining, snappedEnd - sourceY))
      if (take >= remaining) {
        take = Math.min(remaining, allowedSourceHeight)
      }
      fittedSlices.push({ sourceY, sourceHeight: take })
      sourceY += take
      remaining -= take

      if (fittedSlices.length > 200) {
        throw new Error('PDF page count looks invalid. Try exporting again.')
      }
    }
  }

  const totalPages = fittedSlices.length

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
    if (pageIndex > 0) {
      pdf.addPage()
    }

    const pageNumber = pageIndex + 1
    const slice = fittedSlices[pageIndex]
    if (!slice) {
      continue
    }

    let y = marginTop

    pdf.addImage(headerData, 'PNG', marginX, y, headerWidth, headerHeight)
    y += headerHeight + gapAfterHeader

    const { sourceY, sourceHeight } = slice
    const drawHeight = (sourceHeight * contentWidth) / contentCanvas.width

    if (sourceHeight > 0) {
      const pageSlice = document.createElement('canvas')
      pageSlice.width = contentCanvas.width
      pageSlice.height = Math.max(1, Math.ceil(sourceHeight))
      const ctx = pageSlice.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, pageSlice.width, pageSlice.height)
        ctx.drawImage(
          contentCanvas,
          0,
          sourceY,
          contentCanvas.width,
          sourceHeight,
          0,
          0,
          contentCanvas.width,
          sourceHeight,
        )
        pdf.addImage(pageSlice.toDataURL('image/png'), 'PNG', marginX, y, contentWidth, drawHeight)
      }
    }

    const footerHtml = wrapHtmlDocument(
      meta.title,
      buildFooterHtml(meta, siteName, pageNumber, totalPages),
      'padding-top: 0; padding-bottom: 0;',
    )
    const footerCanvas = (await renderHtmlToCanvas(footerHtml)).canvas
    const footerY = pageHeight - marginBottom - footerHeight

    pdf.addImage(
      footerCanvas.toDataURL('image/png'),
      'PNG',
      marginX,
      footerY,
      footerWidth,
      footerHeight,
    )
  }

  pdf.save(filename)
}

export async function downloadNoteFile(
  meta: NoteDownloadMeta,
  content: string,
  format: NoteDownloadFormat,
) {
  if (format === 'pdf') {
    await downloadNotePdf(meta, content)
    return
  }

  const fileContents = buildNoteDownloadContent(meta, content, format)
  const { mimeType } = FORMAT_META[format]
  const blob = new Blob([fileContents], { type: mimeType })
  triggerBlobDownload(blob, buildNoteDownloadFilename(meta, format))
}
