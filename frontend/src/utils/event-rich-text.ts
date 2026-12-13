import DOMPurify from 'dompurify'
const ALLOWED_TAGS = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'UL', 'OL', 'LI'])

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function eventPlainTextToHtml(value: string) {
  const trimmed = value.replace(/\r\n/g, '\n').trim()
  if (!trimmed) {
    return ''
  }

  const escaped = escapeHtml(trimmed).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  return escaped
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`)
    .join('')
}

export function eventRichTextToPlain(html: string) {
  return html
    .replace(/\r\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function isEventRichTextEmpty(html: string | null | undefined) {
  return !eventRichTextToPlain(html ?? '')
}

function looksLikeHtml(value: string) {
  return /<[a-z][\s\S]*>/i.test(value)
}

export function sanitizeEventRichText(html: string | null | undefined) {
  const raw = (html ?? '').trim()
  if (!raw) {
    return ''
  }

  if (!looksLikeHtml(raw)) {
    return eventPlainTextToHtml(raw)
  }

  return DOMPurify.sanitize(raw, { ALLOWED_TAGS: [...ALLOWED_TAGS].map(t => t.toLowerCase()), ALLOWED_ATTR: [] }).trim()
}

export function eventRichTextForEditor(value: string | null | undefined) {
  const raw = (value ?? '').trim()
  if (!raw) {
    return ''
  }

  return looksLikeHtml(raw) ? sanitizeEventRichText(raw) : eventPlainTextToHtml(raw)
}
