import type { Page } from 'playwright'
import type { CatalogueSnapshot } from '../catalogues'
import type { RawDetail } from '../../src/domain/section'
export type DetailIndex = { heading: string; asOf: string; rows: { cells: string[]; detail: string }[] }
/** Read only visible academic content. No session headers, credentials, storage or page source. */
export async function visibleIndex(page: Page): Promise<DetailIndex> {
  return page.evaluate(() => ({
    heading: document.querySelector('h2')?.innerText.trim() || '',
    asOf: document.body.innerText.match(/As of [^\n]+/)?.[0] || '',
    rows: [...document.querySelectorAll('tr')]
      .filter((r) => r.getClientRects().length && r.cells.length === 11 && r.cells[2].querySelector('a'))
      .map((r) => ({
        cells: [...r.cells].map((c) => c.innerText.trim()),
        detail: r.cells[2].querySelector('a')!.getAttribute('href') || '',
      })),
  }))
}
export async function visibleCourse(page: Page): Promise<RawDetail & { heading: string }> {
  return page.evaluate(() => {
    const text = document.body.innerText
    const header = text.match(/Course\s*:\s*([A-Z]+\d+\w*)\s+(.+?)\s*\[/)
    const table = [...document.querySelectorAll('table')].find(
      (t) => t.getClientRects().length && t.rows[0]?.innerText.trim().startsWith('CRN'),
    )
    return {
      heading: document.querySelector('h2')?.innerText.trim() || '',
      course: header?.[1] || '',
      title: header?.[2] || '',
      asOf: text.match(/As of [^\n]+/)?.[0],
      rows: table
        ? [...table.rows]
            .filter((r) => r.getClientRects().length)
            .map((r) => [...r.cells].map((c) => c.innerText.trim()))
        : [],
      prereq: text
        .split('prior to adding a course.):')[1]
        ?.split('Exclusive Course')[0]
        ?.trim()
        .slice(0, 700),
      exclusive: text.split('for an exclusive course.):')[1]?.split('CRN')[0]?.trim().slice(0, 700),
    }
  })
}
export async function visibleDirectory(page: Page): Promise<CatalogueSnapshot['programmes']> {
  return page.evaluate(() => {
    let school = '',
      unit = ''
    return [...document.querySelectorAll('tr')].flatMap((row) => {
      if (!row.getClientRects().length) return []
      const cells = [...row.cells].map((c) => c.innerText.trim())
      if (row.querySelector('th') && cells.length === 1) school = cells[0]
      const link = row.querySelector<HTMLAnchorElement>('a[href*="programme/"]')
      if (!link?.innerText.trim()) return []
      if (cells.length >= 3 && cells[0]) unit = cells[0]
      return [{ school, unit, title: link.innerText.trim(), href: link.href }]
    })
  })
}
export async function visibleRequirements(page: Page): Promise<CatalogueSnapshot['pgDetails'][string]> {
  return page.evaluate(() => {
    const text = document.body.innerText
    const rows = [...document.querySelectorAll('tr')]
      .filter((r) => !r.querySelector('table') && r.innerText.trim() && r.getClientRects().length)
      .map((r) => [...r.cells].map((c) => c.innerText.replace(/\s+/g, ' ').trim()))
    const start = rows.findIndex((r) => /Programme Requirements|Catalogue Term/i.test(r[0]))
    let cursor = Math.max(text.indexOf('Programme Requirements'), 0)
    const tables = [...document.querySelectorAll('table')].filter(
      (t) =>
        t.getClientRects().length &&
        t.rows[0]?.innerText.includes('Course Code') &&
        !t.querySelector('table'),
    )
    const groups = tables.map((t) => {
      const i = text.indexOf(t.innerText, cursor)
      const preceding =
        i >= cursor ? text.slice(cursor, i) : t.parentElement?.innerText?.split('Course Code')[0] || ''
      if (i >= cursor) cursor = i + t.innerText.length
      const headings = preceding
        .split(/\n/)
        .map((v) => v.replace(/\s+/g, ' ').trim())
        .filter((s) => s && s.length < 340)
        .slice(-5)
      const codes = [...t.rows]
        .slice(1)
        .map((r) => r.cells[0]?.innerText.trim())
        .filter((s) => s && /^[A-Z]+\d{3}/.test(s))
      return { headings, codes }
    })
    return {
      groups,
      credits: text.match(/Credit Units Required for Graduation[\s:]+([^\n]+)/i)?.[1]?.trim(),
      catalogue: text.match(/Catalogue Term\s*:\s*([^\n]+)/i)?.[1]?.trim(),
      rows: rows.slice(start < 0 ? 0 : start).filter((r) => r.join(' ').length < 1600),
      links: [...document.links]
        .filter((a) => a.getClientRects().length && a.innerText.trim() && a.href.includes('/course/'))
        .map((a) => a.innerText.replace(/\s+/g, ' ').trim()),
    }
  })
}
