export const CONTENTS_HEADING = /^(?:table of )?contents$/i
export const CHAPTER_HEADING = /^\[?(?:chapter|unit|part|module|lesson)\s+(?:\d+[a-z]?|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i

export async function readPdfOutline(pdf, isActive) {
  async function readBookmarks(items, depth = 0) {
    const branches = await Promise.all(items.map(async (item) => {
      const [page, children] = await Promise.all([
        resolveBookmarkPage(pdf, item.dest),
        readBookmarks(item.items || [], depth + 1),
      ])
      const title = item.title?.trim()
      return page && title ? [{ title, depth, page }, ...children] : children
    }))
    return branches.flat()
  }

  const bookmarks = await pdf.getOutline().then((items) => readBookmarks(items || [])).catch(() => [])
  if (!isActive()) return []
  if (bookmarks.length) return withFirstPage(bookmarks)

  const headings = []
  const seen = new Set()
  for (let pageNumber = 1; pageNumber <= pdf.numPages && isActive(); pageNumber += 1) {
    const page = await pdf.getPage(pageNumber).catch(() => null)
    if (!page || !isActive()) continue
    const content = await page.getTextContent().catch(() => null)
    if (!content) continue
    const lines = content.items.map((item) => `${item.str || ''}${item.hasEOL ? '\n' : ' '}`).join('').split('\n')
    const titles = lines
      .filter((line) => !/(?:\.{2,}|…|\s{3,})\s*\d+\s*$/.test(line))
      .map((line) => line.trim().replace(/\s+/g, ' '))
    const contents = titles.find((title) => CONTENTS_HEADING.test(title))
    const chapterTitles = contents ? [contents] : titles.filter((title) => title.length <= 120 && CHAPTER_HEADING.test(title))
    for (const title of chapterTitles) {
      const key = title.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      headings.push({ title, depth: 0, page: pageNumber })
    }
  }

  if (!isActive()) return []
  if (headings.length) return withFirstPage(headings)
  return Array.from({ length: pdf.numPages }, (_, index) => ({ title: `Page ${index + 1}`, depth: 0, page: index + 1 }))
}

async function resolveBookmarkPage(pdf, destination) {
  if (!destination) return null
  try {
    const target = typeof destination === 'string' ? await pdf.getDestination(destination) : destination
    if (!Array.isArray(target)) return null
    const [reference] = target
    const index = Number.isInteger(reference) ? reference : await pdf.getPageIndex(reference)
    return index >= 0 && index < pdf.numPages ? index + 1 : null
  } catch {
    return null
  }
}

function withFirstPage(entries) {
  return entries[0].page === 1 ? entries : [{ title: 'Page 1', depth: 0, page: 1 }, ...entries]
}
