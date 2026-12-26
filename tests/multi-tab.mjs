/** Two clean tabs sharing one local origin. This never touches the user's own profile. */
import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
const server = process.env.APP_URL
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 45988, open: false }, logLevel: 'error' })
const base = process.env.APP_URL || server.resolvedUrls.local[0]
const dest = resolve(process.env.AUDIT_OUT || '../开发资料/验收/跨学期')
await mkdir(dest, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge' })
const context = await browser.newContext({
  locale: 'zh-CN',
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
const a = await context.newPage(),
  b = await context.newPage()
const button = (page, name) => page.getByRole('button', { name, exact: true })
const row = (page, code) => page.locator('.course-trigger').filter({ hasText: code }).first()
const show = async (page, code) => {
  const c = row(page, code)
  await c.waitFor()
  if ((await c.getAttribute('aria-expanded')) !== 'true') await c.click()
}
const info = { errors: [] }
for (const page of [a, b]) {
  page.setDefaultTimeout(4700)
  page.on('pageerror', (e) => info.errors.push(e.message))
}
try {
  await Promise.all([a.goto(base), b.goto(base)])
  for (const page of [a, b]) {
    await page.locator('.programme-row').filter({ hasText: 'MSAIB' }).first().click()
    await row(page, 'IS5542').waitFor()
  }
  await button(a, 'A 学期').click()
  await row(a, 'IS5113').waitFor()
  await show(a, 'IS5542')
  await button(a, '加入 IS5542 S01').click()
  await a.locator('.block:not(.preview)').waitFor()
  await b.bringToFront()
  await row(b, 'IS5542').getByText('A 学期已选', { exact: true }).waitFor()
  info.bSawA = (await row(b, 'IS5542').innerText()).includes('A 学期已选')
  await show(b, 'IS5542')
  assert.equal(
    await b
      .locator('.slot .action-mini')
      .evaluateAll((ns) => ns.length === 2 && ns.every((n) => n.disabled)),
    true,
  )
  await show(b, 'IS6423')
  await button(b, '加入 IS6423 S01').click()
  await b.locator('.block:not(.preview)').waitFor()
  await a.bringToFront()
  await button(a, '学年安排').click()
  await a.locator('.term-line').first().waitFor()
  info.annual = await a.locator('.term-line').allInnerTexts()
  assert.match(info.annual[0], /IS5542/)
  assert.match(info.annual[1], /IS6423/)
  await a.keyboard.press('Escape')
  await show(a, 'IS5542')
  await button(a, '移除 IS5542 S01').click()
  await b.bringToFront()
  await row(b, 'IS5542').filter({ hasNotText: 'A 学期已选' }).waitFor()
  await show(b, 'IS5542')
  await button(b, '加入 IS5542 S01').click()
  await a.bringToFront()
  await row(a, 'IS5542').getByText('B 学期已选', { exact: true }).waitFor()
  info.reactivated = true
  assert.match(await a.locator('.term-controls [aria-pressed=true]').innerText(), /A 学期/)
  assert.match(await b.locator('.term-controls [aria-pressed=true]').innerText(), /B 学期/)
  await b.reload()
  await b.locator('.block:not(.preview)').nth(1).waitFor()
  assert.equal(await b.locator('.block:not(.preview)').count(), 2)
  assert.deepEqual(info.errors, [])
  info.passed = true
} finally {
  await writeFile(resolve(dest, '双标签页.json'), JSON.stringify(info, null, 2))
  await browser.close()
  await server?.close()
}
console.log('两标签页切换学期、查重、反向解锁与刷新恢复均通过')
