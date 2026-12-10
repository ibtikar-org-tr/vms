import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import { SITE_NAME } from '../../../seo/config'
import { htmlToMarkdown, markdownToHtml } from './note-markdown'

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
  const exported = escapeHtml(exportedAt)

  return `
  <header>
    <h1>${title}</h1>
    <dl>
      <dt>الموقع</dt><dd>${site}</dd>
      <dt>المشروع</dt><dd>${projectName}</dd>
      <dt>معرّف المشروع</dt><dd dir="ltr">${projectId}</dd>
      <dt>تاريخ التصدير</dt><dd dir="ltr">${exported}</dd>
    </dl>
  </header>
  <main>
${bodyHtml}
  </main>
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
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem auto; max-width: 48rem; line-height: 1.6; color: #111; }
    header { border-bottom: 1px solid #e6e6e6; margin-bottom: 1.5rem; padding-bottom: 1rem; }
    header h1 { margin: 0 0 0.75rem; font-size: 1.5rem; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 1rem; margin: 0; font-size: 0.875rem; color: #555; }
    dt { font-weight: 600; }
    dd { margin: 0; }
    main :is(h1,h2,h3) { line-height: 1.25; }
    main ul, main ol { padding-inline-start: 1.5rem; }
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

async function downloadNotePdf(meta: NoteDownloadMeta, content: string) {
  const siteName = meta.siteName?.trim() || SITE_NAME
  const exportedAt = new Date().toISOString()
  const bodies = resolveBodies(content, meta.contentType)
  const filename = buildNoteDownloadFilename(meta, 'pdf')
  const html = buildHtmlFile(meta, bodies.html, exportedAt, siteName)

  const iframe = await loadIframeDocument(html)
  await waitForNextPaint()
  // Give fonts/layout a beat after write().
  await new Promise((resolve) => window.setTimeout(resolve, 50))

  try {
    const source =
      iframe.contentDocument?.body ??
      iframe.contentDocument?.documentElement ??
      null

    if (!source) {
      throw new Error('PDF source document was empty')
    }

    const canvas = await html2canvas(source, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      imageTimeout: 0,
      windowWidth: 794,
      width: 794,
      onclone: (_clonedDoc, element) => {
        element.style.width = '794px'
        element.style.margin = '0'
        element.style.background = '#ffffff'
        element.style.color = '#111111'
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
