import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
const root = process.env.APP_URL || 'http://127.0.0.1:5178/'
const out = resolve('../开发资料/验收')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (const [width, height] of process.argv.length > 2
    ? process.argv.slice(2).map((x) => x.split('x').map(Number))
    : [
        [1440, 900],
        [1366, 768],
        [390, 844],
      ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
      locale: 'zh-CN',
    })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => console.log('JS error', e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 190))
    })
    const snap = async (name) => {
      await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      })
      await page.screenshot({ path: resolve(out, name + '-' + width + '.png'), animations: 'disabled' })
    }
    await page.goto(root)
    await page.locator('.block').first().waitFor({ state: 'attached', timeout: 11000 })
    await snap('01-专业选择')
    console.log(
      width,
      await page.evaluate(() => ({
        page: [document.body.scrollWidth, document.body.scrollHeight],
        first: document.querySelector('.block')?.getBoundingClientRect().toJSON(),
        rows: [...document.querySelectorAll('.block')].map((n) => [
          n.innerText,
          n.clientHeight,
          n.scrollHeight,
        ]),
      })),
    )
    await page.locator('.programme-row').filter({ hasText: 'MSAIB' }).first().click()
    await page.locator('.course-row').first().waitFor()
    await snap('02-课程库')
    await page.locator('.course-trigger').filter({ hasText: 'IS6423' }).click()
    await page.getByRole('button', { name: '加入 IS6423 S01', exact: true }).click()
    await page.locator('.block').first().waitFor({ state: 'attached' })
    await snap('03-选班')
    await ctx.close()
  }
} finally {
  await browser.close()
}
