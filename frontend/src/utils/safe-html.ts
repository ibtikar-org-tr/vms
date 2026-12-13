import DOMPurify from 'dompurify'

/** Shared boundary for user/AI HTML. Keep editor formatting, remove active content. */
export function safeHtml(html: string) {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p','br','strong','b','em','i','u','s','strike','ul','ol','li','blockquote','pre','code','a','h1','h2','h3','h4','hr','span','div','table','thead','tbody','tr','th','td'],
    ALLOWED_ATTR: ['href','title','dir','lang','class','style','data-type','data-id','data-label','colspan','rowspan'],
    FORBID_TAGS: ['script','style','iframe','form','input','button','svg','math','object','embed'],
    FORBID_ATTR: ['id','name'],
    ALLOW_DATA_ATTR: false,
    SANITIZE_NAMED_PROPS: true,
  })
  const template = document.createElement('template')
  template.innerHTML = clean
  for (const element of template.content.querySelectorAll<HTMLElement>('[style]')) {
    const original = element.style.cssText
    element.removeAttribute('style')
    for (const declaration of original.split(';')) {
      const separator = declaration.indexOf(':')
      const property = declaration.slice(0, separator).trim().toLowerCase()
      const value = declaration.slice(separator + 1).trim()
      if (['font-size','font-weight','font-style','text-align','text-decoration','direction','color','background-color'].includes(property) && /^[#a-z0-9.,%\s-]+$/i.test(value)) element.style.setProperty(property,value)
    }
  }
  return template.innerHTML
}
