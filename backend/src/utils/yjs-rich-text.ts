import * as Y from 'yjs'

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function xmlTextToHtml(text: Y.XmlText) {
  return text
    .toDelta()
    .map((operation: { insert?: unknown; attributes?: Record<string,unknown> }) => {
      if (typeof operation.insert !== 'string') {
        return ''
      }

      let chunk = escapeHtml(operation.insert)
      const attributes = operation.attributes ?? {}

      if (attributes.bold) {
        chunk = `<strong>${chunk}</strong>`
      }

      if (attributes.italic) {
        chunk = `<em>${chunk}</em>`
      }

      if (attributes.underline) {
        chunk = `<u>${chunk}</u>`
      }

      if (attributes.textStyle && typeof attributes.textStyle === 'object') {
        const fontSize = (attributes.textStyle as { fontSize?: string }).fontSize
        if (fontSize) {
          chunk = `<span style="font-size:${escapeHtml(fontSize)}">${chunk}</span>`
        }
      }

      return chunk
    })
    .join('')
}

const STRONG_RTL_RE =
  /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/
const STRONG_LTR_RE = /[A-Za-z]/

function detectDirectionFromText(text: string): 'ltr' | 'rtl' {
  for (const char of text) {
    if (STRONG_RTL_RE.test(char)) {
      return 'rtl'
    }

    if (STRONG_LTR_RE.test(char)) {
      return 'ltr'
    }
  }

  return 'rtl'
}

function xmlTextToPlainText(text: Y.XmlText) {
  return text
    .toDelta()
    .map((operation: { insert?: unknown }) => (typeof operation.insert === 'string' ? operation.insert : ''))
    .join('')
}

function xmlElementTextContent(node: Y.XmlElement): string {
  const parts: string[] = []

  node.forEach((child) => {
    if (child instanceof Y.XmlText) {
      parts.push(xmlTextToPlainText(child))
      return
    }

    if (child instanceof Y.XmlElement) {
      if (child.nodeName === 'mention') {
        const label = child.getAttribute('label') ?? child.getAttribute('id') ?? ''
        parts.push(`@${label}`)
        return
      }

      parts.push(xmlElementTextContent(child))
    }
  })

  return parts.join('')
}

function blockDirAttribute(node: Y.XmlElement) {
  const textDirection = node.getAttribute('textDirection')

  if (textDirection === 'ltr' || textDirection === 'rtl') {
    return ` dir="${textDirection}" data-text-direction="${textDirection}"`
  }

  const dir = node.getAttribute('dir')
  if (dir === 'ltr' || dir === 'rtl') {
    return ` dir="${dir}" data-text-direction="auto"`
  }

  const resolved = detectDirectionFromText(xmlElementTextContent(node))
  return ` dir="${resolved}" data-text-direction="auto"`
}

function xmlNodeToHtml(node: Y.XmlText | Y.XmlElement): string {
  if (node instanceof Y.XmlText) {
    return xmlTextToHtml(node)
  }

  const inner = node
    .toArray()
    .map((child) => xmlNodeToHtml(child as Y.XmlText | Y.XmlElement))
    .join('')

  switch (node.nodeName) {
    case 'paragraph':
      return `<p${blockDirAttribute(node)}>${inner || '<br>'}</p>`
    case 'heading': {
      const level = node.getAttribute('level') ?? 1
      return `<h${level}${blockDirAttribute(node)}>${inner}</h${level}>`
    }
    case 'bulletList':
      return `<ul>${inner}</ul>`
    case 'orderedList':
      return `<ol>${inner}</ol>`
    case 'listItem':
      return `<li${blockDirAttribute(node)}>${inner}</li>`
    case 'blockquote':
      return `<blockquote${blockDirAttribute(node)}>${inner}</blockquote>`
    case 'codeBlock':
      return `<pre><code>${inner}</code></pre>`
    case 'hardBreak':
      return '<br>'
    case 'mention': {
      const id = escapeHtml(String(node.getAttribute('id') ?? ''))
      const label = escapeHtml(String(node.getAttribute('label') ?? node.getAttribute('id') ?? ''))
      return `<span data-type="mention" data-id="${id}" data-label="${label}" class="note-mention">@${label}</span>`
    }
    default:
      return inner
  }
}

export function xmlFragmentToHtml(fragment: Y.XmlFragment) {
  if (fragment.length === 0) {
    return ''
  }

  return fragment
    .toArray()
    .map((node) => xmlNodeToHtml(node as Y.XmlText | Y.XmlElement))
    .join('')
}

export function xmlFragmentToPlainText(fragment: Y.XmlFragment) {
  const parts: string[] = []

  fragment.forEach((node) => {
    if (node instanceof Y.XmlText) {
      parts.push(xmlTextToPlainText(node))
      return
    }

    if (node instanceof Y.XmlElement) {
      if (node.nodeName === 'mention') {
        const label = node.getAttribute('label') ?? node.getAttribute('id') ?? ''
        parts.push(`@${label}`)
        return
      }

      parts.push(xmlFragmentToPlainText(node as unknown as Y.XmlFragment))
      if (['paragraph', 'heading', 'listItem', 'blockquote'].includes(node.nodeName)) {
        parts.push('\n')
      }
    }
  })

  return parts.join('').replace(/\n+/g, '\n').trim()
}

export function sanitizeNotePreview(preview: string | null | undefined) {
  if (!preview) {
    return null
  }

  const stripped = preview
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

  return stripped || null
}

function createContentPreview(content: string) {
  const normalized = sanitizeNotePreview(content)
  if (!normalized) {
    return null
  }

  return normalized.length > 200 ? `${normalized.slice(0, 197)}...` : normalized
}

export function extractNoteContent(doc: Y.Doc) {
  const fragment = doc.getXmlFragment('default')
  if (fragment.length > 0) {
    const html = xmlFragmentToHtml(fragment)
    return {
      html,
      preview: createContentPreview(xmlFragmentToPlainText(fragment)),
    }
  }

  const legacyText = doc.getText('content').toString()
  return {
    html: legacyText,
    preview: createContentPreview(legacyText),
  }
}

export function extractMarkdownNoteContent(doc: Y.Doc) {
  const markdown = doc.getText('markdown').toString()
  return {
    content: markdown,
    preview: createContentPreview(markdown),
  }
}
