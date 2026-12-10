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

function buildHtmlDocumentBody(
  meta: NoteDownloadMeta,
  bodyHtml: string,
  exportedAt: string,
  siteName: string,
) {
  const title = escapeHtml(meta.title)
  const projectName = escapeHtml(meta.projectName)
  const projectId = escapeHtml(meta.projectId)
  const site = escapeHtml(siteName)
  const organization = escapeHtml(ORGANIZATION_NAME)
  const exported = escapeHtml(exportedAt)
  const logoUrl = escapeHtml(resolvePublicAssetUrl('/square_logo.svg'))

  return `
  <header class="brand-bar">
    <div class="brand-left">
      <img class="brand-logo" src="${logoUrl}" alt="" width="28" height="28" />
      <div class="brand-text">
        <div class="brand-title">${site}</div>
        <div class="brand-sub">${organization} · Project Note</div>
      </div>
    </div>
  </header>

  <header class="doc-header">
    <p class="doc-label">مذكرة مشروع / Project Note</p>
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
        <dd dir="ltr">${projectId}</dd>
      </div>
      <div class="meta-row">
        <dt>تاريخ التصدير</dt>
        <dd dir="ltr">${exported}</dd>
      </div>
    </dl>
  </header>

  <main class="note-body">
${bodyHtml}
  </main>

  <footer class="pdf-footer">
    مذكرة مشروع · ${site} · ${projectName}
  </footer>
`
}

function buildHtmlFile(meta: NoteDownloadMeta, bodyHtml: string, exportedAt: string, siteName: string) {
  const title = escapeHtml(meta.title)
  const projectName = escapeHtml(meta.projectName)
  const projectId = escapeHtml(meta.projectId)
  const site = escapeHtml(siteName)
  const exported = escapeHtml(exportedAt)
  const fontRegular = escapeHtml(resolvePublicAssetUrl('/fonts/Tajawal-Regular.ttf'))
  const fontBold = escapeHtml(resolvePublicAssetUrl('/fonts/Tajawal-Bold.ttf'))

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
  <style>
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
      width: 794px;
      padding: 36px 48px 48px;
      font-family: 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.55;
      color: ${PDF_INK};
      direction: rtl;
      text-align: right;
      -webkit-font-smoothing: antialiased;
    }

    .brand-bar {
      display: flex;
      flex-direction: row-reverse;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 18px;
      padding-bottom: 12px;
      border-bottom: 1px solid ${PDF_LINE};
    }
    .brand-left {
      display: flex;
      flex-direction: row-reverse;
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
      line-height: 1.3;
    }
    .brand-sub {
      margin-top: 2px;
      font-size: 8pt;
      color: ${PDF_MUTED};
      line-height: 1.3;
    }

    .doc-header {
      margin-bottom: 18px;
      padding-bottom: 14px;
      border-bottom: 1.5px solid ${PDF_BRAND};
    }
    .doc-label {
      margin: 0 0 6px;
      font-size: 8pt;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: ${PDF_BRAND};
    }
    .doc-title {
      margin: 0;
      font-size: 20pt;
      font-weight: 700;
      line-height: 1.3;
      color: ${PDF_INK};
    }

    .meta {
      display: grid;
      gap: 6px;
      margin: 12px 0 0;
      padding: 12px 14px;
      border: 1px solid ${PDF_LINE};
      border-radius: 10px;
      background: ${PDF_SOFT};
    }
    .meta-row {
      display: grid;
      grid-template-columns: 7.5rem 1fr;
      gap: 8px 12px;
      align-items: baseline;
    }
    .meta dt {
      margin: 0;
      font-size: 9pt;
      font-weight: 700;
      color: ${PDF_BRAND};
    }
    .meta dd {
      margin: 0;
      font-size: 9.5pt;
      color: ${PDF_MUTED};
      overflow-wrap: anywhere;
    }

    .note-body {
      color: ${PDF_BODY};
      font-size: 10.5pt;
      line-height: 1.6;
    }
    .note-body > *:first-child { margin-top: 0; }
    .note-body > *:last-child { margin-bottom: 0; }
    .note-body :is(h1, h2, h3) {
      color: ${PDF_BRAND};
      font-weight: 700;
      line-height: 1.35;
      border-bottom: 0.8px solid ${PDF_LINE};
      padding-bottom: 5px;
      margin: 18px 0 10px;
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
      margin-top: 28px;
      padding-top: 10px;
      border-top: 1px solid ${PDF_LINE};
      font-size: 8pt;
      color: ${PDF_FAINT};
      text-align: center;
    }
  </style>
</head>
<body>
${buildHtmlDocumentBody(meta, bodyHtml, exportedAt, siteName)}
</body>
</html>
`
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
  const exportedAt = new Date().toISOString()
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

function loadIframeDocument(html: string) {
  return new Promise<HTMLIFrameElement>((resolve, reject) => {
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.cssText =
      'position:fixed;left:0;top:0;width:794px;height:1123px;border:0;opacity:1;pointer-events:none;z-index:2147483646;background:#fff;'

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
    'fonts' in doc && doc.fonts
      ? doc.fonts.ready.catch(() => undefined)
      : Promise.resolve()

  const images = Array.from(doc.images ?? [])
  await Promise.all([
    fontReady,
    ...images.map(
      (image) =>
        image.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              image.addEventListener('load', () => resolve(), { once: true })
              image.addEventListener('error', () => resolve(), { once: true })
            }),
    ),
  ])
}

async function downloadNotePdf(meta: NoteDownloadMeta, content: string) {
  const siteName = meta.siteName?.trim() || SITE_NAME
  const exportedAt = new Date().toISOString()
  const bodies = resolveBodies(content, meta.contentType)
  const filename = buildNoteDownloadFilename(meta, 'pdf')
  const html = buildHtmlFile(meta, bodies.html, exportedAt, siteName)

  const iframe = await loadIframeDocument(html)
  const doc = iframe.contentDocument

  try {
    if (!doc?.body) {
      throw new Error('PDF source document was empty')
    }

    await waitForDocumentAssets(doc)
    await waitForNextPaint()
    await new Promise((resolve) => window.setTimeout(resolve, 120))

    const contentHeight = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight, 1123)
    iframe.style.height = `${contentHeight}px`

    const source = doc.body
    const canvas = await html2canvas(source, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      imageTimeout: 1500,
      windowWidth: 794,
      width: 794,
      onclone: (_clonedDoc, element) => {
        element.style.width = '794px'
        element.style.margin = '0'
        element.style.background = '#ffffff'
        element.style.color = PDF_INK
      },
    })

    if (!canvas.width || !canvas.height) {
      throw new Error('PDF canvas was empty')
    }

    const imageData = canvas.toDataURL('image/png')
    const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' })
    const pageWidth = pdf.internal.pageSize.getWidth()
    const pageHeight = pdf.internal.pageSize.getHeight()
    const imgWidth = pageWidth
    const imgHeight = (canvas.height * imgWidth) / canvas.width

    let remaining = imgHeight
    let position = 0

    pdf.addImage(imageData, 'PNG', 0, position, imgWidth, imgHeight)
    remaining -= pageHeight

    while (remaining > 1) {
      position -= pageHeight
      pdf.addPage()
      pdf.addImage(imageData, 'PNG', 0, position, imgWidth, imgHeight)
      remaining -= pageHeight
    }

    pdf.save(filename)
  } finally {
    iframe.remove()
  }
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
