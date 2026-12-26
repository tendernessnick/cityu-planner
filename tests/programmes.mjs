/** Open every programme via the UI. Confirm the displayed courses and the transferred URL for all terms. */
import { chromium } from 'playwright'
import { preview } from 'vite'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const server = process.env.APP_URL
  ? null
  : await preview({ preview: { port: 45982, host: '127.0.0.1', open: false }, logLevel: 'error' })
const url = process.env.APP_URL || server.resolvedUrls.local[0]
const out = resolve('../开发资料/验收')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ headless: true, channel: 'msedge' })
const context = await browser.newContext({
  locale: 'zh-CN',
  viewport: { width: 1380, height: 844 },
  reducedMotion: 'reduce',
})
const page = await context.newPage()
page.setDefaultTimeout(5500)
const errors = [],
  rows = [],
  external = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (new URL(r.url()).origin !== new URL(url).origin) external.push(r.url())
})
const dir = JSON.parse(await readFile(resolve('public/data/directory.json'), 'utf8'))
let selected = false
try {
  await page.goto(url)
  await page.locator('.programme-row').first().waitFor()
  const order = [...dir.programmes].sort((a, b) => a.id.localeCompare(b.id))
  let i = 0
  for (const prog of order) {
    const slug = prog.id.replaceAll('/', '_').replaceAll('(', '-').replaceAll(')', '')
    const source = (p) =>
      p.url().endsWith('/v1/' + prog.cohort + '/' + slug + '/' + p.url().split('/').at(-1)) &&
      p.url().endsWith('.json')
    if (selected) await page.locator('.heading-switch').click()
    const picker = selected ? page.getByRole('dialog') : page
    const entry = picker.locator('.programme-row').filter({
      has: page
        .locator('small')
        .filter({ hasText: new RegExp('^' + prog.id.replace(/[()]/g, '\\$&') + '\\s*·') }),
    })
    assert.equal(await entry.count(), 1, prog.id + ' 必须唯一')
    const next = page.waitForResponse(source)
    await entry.click()
    selected = true
    const response = await next
    const first = await response.json()
    const orderTerms = [first.term, ...dir.terms.filter((t) => t !== first.term)]
    for (const [j, t] of orderTerms.entries()) {
      let packet = first
      if (j) {
        const upcoming = page.waitForResponse((r) => source(r) && r.url().endsWith('/' + t + '.json'))
        await page
          .getByRole('button', {
            name: t.endsWith('09') ? 'A 学期' : t.endsWith('02') ? 'B 学期' : '暑期',
            exact: true,
          })
          .click()
        packet = await (await upcoming).json()
      }
      assert.equal(packet.programme.id, prog.id)
      assert.equal(packet.term, t)
      await page.locator('.courses .count').waitFor()
      const codes = packet.courses
        .filter((c) =>
          c.sections.some(
            (s) =>
              !s.notes.some(
                (n) =>
                  /^only for programme:/i.test(n) &&
                  !n.split(':')[1].trim().split(/,\s*/).includes(prog.id),
              ),
          ),
        )
        .map((c) => c.code)
        .sort()
      const shown = (await page.locator('.course-trigger .course-code strong').allTextContents()).sort()
      assert.deepEqual(shown, codes, prog.id + ' ' + t + ' 课号不符')
      assert.equal(await page.locator('.block').count(), 0)
      assert.equal(await page.locator('.courses .notice[role=status]').count(), 0)
      const overflow = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.intro,.context,.course-code,.course-title,.panel-heading,.header-actions',
          ),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 2)
          .map((e) => e.className),
      )
      if (overflow.length) errors.push({ prog: prog.id, term: t, overflow })
      if (codes.length) {
        await page.locator('.course-trigger').first().click()
        await page.locator('.slot').first().waitFor()
        const id = await page.locator('.course-trigger').first().locator('strong').innerText()
        const crn = await page.locator('.slot-name span').first().innerText()
        assert.ok(packet.courses.find((c) => c.code === id)?.sections.some((s) => 'CRN ' + s.crn === crn))
      }
      rows.push([prog.id, t, shown.length])
    }
    if (++i % 20 === 0) console.log(i + ' 个专业已验证')
  }
  assert.equal(rows.length, dir.programmes.length * dir.terms.length)
  assert.equal(errors.length, 0, JSON.stringify(errors.slice(0, 3)))
  assert.deepEqual(external, [])
  console.log('Edge 逐专业、逐学期验证通过', rows.length)
} finally {
  await writeFile(
    resolve(out, 'Edge全专业逐学期.json'),
    JSON.stringify({ rows, errors, external }, null, 1),
  )
  await browser.close()
  await server?.close()
}
