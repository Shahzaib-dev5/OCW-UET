import DOMPurify from 'dompurify'
import { CHAPTER_HEADING, CONTENTS_HEADING } from './documentOutline'

export function prepareWordPreview(html) {
  const template = document.createElement('template')
  template.innerHTML = DOMPurify.sanitize(html, { FORBID_ATTR: ['data-preview-heading'] })
  const headings = Array.from(template.content.querySelectorAll('h1, h2, h3, h4, h5, h6, p'))
    .map((element) => ({
      element,
      title: (element.textContent || '').trim().replace(/\s+/g, ' '),
      level: element.tagName === 'P' ? 0 : Number(element.tagName[1]),
    }))
    .filter(({ title, level }) => title && (level || (
      title.length <= 120 && (CHAPTER_HEADING.test(title) || CONTENTS_HEADING.test(title))
    )))
  const firstLevel = headings.reduce((minimum, { level }) => level ? Math.min(minimum, level) : minimum, 6)
  const entries = [{ title: 'Start of document', depth: 0 }]

  for (const { element, title, level } of headings) {
    element.dataset.previewHeading = String(entries.length)
    element.tabIndex = -1
    entries.push({ title, depth: level ? level - firstLevel : 0 })
  }

  return { markup: { __html: template.innerHTML }, entries }
}
