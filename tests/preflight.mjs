/** Independent UI observations, run in a clean browser against a specified local release. */
import { chromium } from 'playwright'
import { preview } from 'vite'
import { resolve } from 'node:path'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const out = resolve(process.env.AUDIT_OUT || '../开发资料/验收/边界核验')
await mkdir(out, { recursive: true })
const server = process.env.APP_URL
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 45985, open: false }, logLevel: 'error' })
const url = process.env.APP_URL || server.resolvedUrls.local[0]
const browser = await chromium.launch({ headless: true, channel: 'msedge' })
const ctx = await browser.newContext({
  locale: 'zh-CN',
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  acceptDownloads: true,
  timezoneId: 'Asia/Hong_Kong',
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(5500)
const dialog = page.getByRole('dialog')
const button = (name, where = page) => where.getByRole('button', { name, exact: true })
const shot = async (s) => {
  await page.mouse.move(1, 1)
  await page.screenshot({ path: resolve(out, s + '.png'), animations: 'disabled' })
}
const query = page.getByRole('textbox', { name: '搜索课程' })
const w = page.getByRole('combobox', { name: '查看教学周' })
const info = {}
const setProfile = async (pid, first = false) => {
  if (!first) await page.locator('.heading-switch').click()
  const where = first ? page : dialog
  await where.getByRole('textbox', { name: '搜索专业' }).fill(pid)
  const row = where
    .locator('.programme-row')
    .filter({ has: page.locator('small').filter({ hasText: new RegExp('^' + pid + '\\s*·') }) })
  await row.click()
  await page.locator('.courses .count').waitFor()
  await page.locator('.prog-context').getByText(pid, { exact: true }).first().waitFor()
}
const course = async (code) => {
  await query.fill(code)
  const entry = page.locator('.course-trigger').filter({ hasText: code }).first()
  await entry.waitFor()
  if ((await entry.getAttribute('aria-expanded')) !== 'true') await entry.click()
  return entry
}
const close = async () => {
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
}
try {
  await page.goto(url)
  await setProfile('MSAIB', true)
  await course('IS6423')
  info.is6423 = await page.locator('.slot-name').allInnerTexts()
  await button('加入 IS6423 S01').click()
  await page.locator('.block:not(.preview)').waitFor()
  await page.mouse.move(4, 4)
  info.weekLabels = await w.locator('option').allInnerTexts()
  for (const monday of ['2027-02-01', '2027-02-08', '2027-02-15']) {
    await w.selectOption(monday)
    info[monday] = await page.locator('.block:not(.preview)').count()
    if (monday === '2027-02-08') await shot('01-春节周')
  }
  await w.selectOption('')
  await button('导出课表').click()
  const pending = page.waitForEvent('download')
  await dialog.locator('button').filter({ hasText: '日历文件' }).click()
  const file = await pending
  await file.saveAs(resolve(out, 'IS6423-S01.ics'))
  const ics = await readFile(resolve(out, 'IS6423-S01.ics'), 'utf8')
  info.calendar = ics.split('\r\n').filter((r) => /^(DTSTART|DTEND|RRULE|EXDATE)/.test(r))
  await close()
  await course('IS6912')
  await button('加入 IS6912 D61').click()
  info.unknown = await page.locator('.unknown-line').innerText()
  await setProfile('MSSDS1')
  info.electiveLabel = await (await course('PIA5510')).innerText()
  await shot('02-选修课分类')
  await setProfile('MSPACG')
  await button('设置专业及分流').click()
  await dialog.getByLabel('分流（Stream）').fill('PA')
  await button('使用此专业', dialog).click()
  await page.locator('.course-trigger').filter({ hasText: 'AC5512' }).waitFor()
  info.notAllowedInList = await page.locator('.course-trigger').filter({ hasText: 'AC6533' }).count()
  await button('培养方案').click()
  const cg = dialog.locator('.pool-row').filter({ hasText: 'AC6533' })
  info.notAllowedInCurriculum = await cg.innerText()
  await cg.scrollIntoViewIfNeeded()
  await shot('03-专业会计分流')
  await close()
  await setProfile('MSCHEM1')
  const mixed = await course('CHEM6127')
  info.creditLabel = await mixed.innerText()
  info.sectionSummary = await page.locator('.slot-name').allInnerTexts()
  await shot('04-同课不同学分')
  await course('CHEM6128')
  await button('加入 CHEM6128 C61').click()
  await page.mouse.move(4, 4)
  info.splitDates = {}
  for (const monday of ['2027-01-25', '2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22']) {
    await w.selectOption(monday)
    info.splitDates[monday] = await page
      .locator('.block:not(.preview)')
      .evaluateAll((ns) => ns.map((n) => n.title.split('\n').slice(1)))
  }
  await setProfile('MSDS1')
  await course('DSC6017')
  info.internship = await page.locator('.course-row.expanded').innerText()
  await page.locator('.slot-details').first().click()
  info.internshipDetail = await dialog.innerText()
  await shot('05-实习限制')
  await close()
  await setProfile('MBANUGC')
  await button('暑期').click()
  await page.locator('.courses .count').waitFor()
  await course('FB6709D')
  info.mba = await page.locator('.course-row.expanded').innerText()
  await shot('07-暑期续行')
  info.errors = errors
  assert.deepEqual(errors, [])
  assert.equal(info.is6423.length, 3)
  assert.match(info.unknown, /1 个班次/)
  assert.match(JSON.stringify(info.splitDates['2027-01-25']), /21:50/)
  assert.match(JSON.stringify(info.splitDates['2027-02-01']), /20:50/)
  assert.match(JSON.stringify(info.splitDates['2027-02-22']), /21:50/)
  if (process.env.CHECK_FIXED !== '0') {
    assert.equal(info['2027-02-08'], 0)
    assert.equal(info['2027-02-15'], 1)
    assert.match(info.calendar.join(' '), /EXDATE:20270210T010000Z/)
    assert.match(info.weekLabels.join(' '), /第 5 周 · 02\/15/)
    assert.match(info.electiveLabel, /选修课/)
    assert.match(info.notAllowedInCurriculum, /受限/)
    assert.match(info.creditLabel, /3.5[–/]7/)
    assert.match(info.internshipDetail, /2nd year/)
    assert.doesNotMatch(info.mba, /星期待定/)
    assert.deepEqual(info.splitDates['2027-02-08'], [])
  }
} finally {
  await writeFile(resolve(out, '边界测试.json'), JSON.stringify(info, null, 2))
  console.log(JSON.stringify(info, null, 2))
  await browser.close()
  await server?.close()
}
