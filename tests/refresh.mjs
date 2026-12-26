/** Regression for closing the document between layout and IndexedDB commit. */
import { chromium, webkit, firefox } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const out = resolve(process.env.AUDIT_OUT || '../开发资料/验收/跨学期')
await mkdir(out, { recursive: true })
const server = process.env.APP_URL
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 45992, open: false }, logLevel: 'error' })
const base = process.env.APP_URL || server.resolvedUrls.local[0]
const engine = process.argv[2] || 'webkit',
  repeat = Number(process.argv[3] || 12)
const browser =
  engine === 'webkit'
    ? await webkit.launch()
    : engine === 'firefox'
      ? await firefox.launch()
      : await chromium.launch({ channel: engine })
const page = await browser.newPage({
  viewport: { width: 1366, height: 860 },
  reducedMotion: 'reduce',
  locale: 'zh-CN',
})
page.setDefaultTimeout(7000)
const observations = [],
  errors = []
page.on('pageerror', (e) => errors.push(e.message))
try {
  await page.goto(base)
  await page.locator('.programme-row').filter({ hasText: 'MSAIB' }).first().click()
  for (let n = 0; n < repeat; n++) {
    const expected = n % 2 ? 'S02' : 'S01'
    const row = page.locator('.course-trigger').filter({ hasText: 'IS6423' })
    await row.click()
    await page
      .getByRole('button', { name: (n ? '换班' : '加入') + ' IS6423 ' + expected, exact: true })
      .click()
    const active = page.locator('.block:not(.preview)')
    assert.match(await active.first().innerText(), new RegExp(expected))
    await page.reload()
    await active.first().waitFor()
    const actual = await active.first().innerText()
    observations.push({ iteration: n + 1, expected, actual: actual.split('\n')[1] })
    assert.equal(await active.count(), 1)
    assert.match(actual, new RegExp(expected))
  }
  assert.deepEqual(errors, [])
  console.log(engine, observations.length, '次换班或添加后立即刷新均恢复正确')
} finally {
  await writeFile(
    resolve(out, engine + '-即时刷新.json'),
    JSON.stringify({ observations, errors }, null, 2),
  )
  await browser.close()
  await server?.close()
}
