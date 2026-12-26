/** End-to-end regression of the taught planner with real course packets and isolated storage. */
import { chromium, firefox, webkit } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const out = resolve(process.env.AUDIT_OUT || '../开发资料/验收/跨学期')
await mkdir(out, { recursive: true })
const server = process.env.APP_URL
  ? null
  : await preview({ preview: { port: 45986, host: '127.0.0.1', open: false }, logLevel: 'error' })
const base = process.env.APP_URL || server.resolvedUrls.local[0]
const engine = process.argv[2] || 'msedge'
const browser =
  engine === 'webkit'
    ? await webkit.launch()
    : engine === 'firefox'
      ? await firefox.launch()
      : await chromium.launch({ headless: true, channel: engine })
const ctx = await browser.newContext({
  locale: 'zh-CN',
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  acceptDownloads: true,
  timezoneId: 'Asia/Hong_Kong',
})
const page = await ctx.newPage()
page.setDefaultTimeout(6500)
const errors = [],
  passed = [],
  layout = []
page.on('pageerror', (e) => errors.push(e.message))
const dialog = page.getByRole('dialog')
const btn = (name, scope = page) => scope.getByRole('button', { name, exact: true })
const q = page.getByRole('textbox', { name: '搜索课程' })
const shot = async (name) => {
  await page.mouse.move(2, 2)
  if (!(await dialog.isVisible())) await page.locator('.toast').waitFor({ state: 'hidden', timeout: 10000 })
  await page.screenshot({ path: resolve(out, engine + '-' + name + '.png'), animations: 'disabled' })
}
const go = async (code) => {
  const names = { A: 'A 学期', B: 'B 学期', S: '暑期' }
  await btn(names[code]).click()
  await page.locator('.courses .count').waitFor()
  await q.waitFor()
}
const open = async (code) => {
  await q.fill(code)
  const row = page.locator('.course-trigger').filter({ hasText: code }).first()
  await row.waitFor()
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click()
  return row
}
const close = async () => {
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
}
const list = async () => await page.locator('.course-trigger .course-code strong').allInnerTexts()
const menu = page.getByRole('group', { name: '课程类别' })
const pick = async (code, s) => {
  await open(code)
  await btn('加入 ' + code + ' ' + s).click()
}
const locked = async (code, prefix) => {
  const row = await open(code)
  assert.ok((await row.innerText()).includes(prefix + '已选'), (await row.innerText()) + prefix)
  const controls = page.locator('.slot .action-mini')
  assert.ok((await controls.count()) > 0)
  assert.ok(await controls.evaluateAll((ns) => ns.every((n) => n.disabled)))
  assert.ok(await page.locator('.prior-term').isVisible())
}
const pass = (t) => {
  console.log(engine, t)
  passed.push(t)
}
const choose = async (id, first = false) => {
  if (!first) await page.locator('.heading-switch').click()
  const root = first ? page : dialog
  await root.getByRole('textbox', { name: '搜索专业' }).fill(id)
  await root.locator('.programme-row').first().click()
  await page.locator('.courses .count').waitFor()
}
async function measure(width) {
  await page.setViewportSize({ width, height: 850 })
  await page.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))))
  const findings = await page.evaluate(() => {
    const visible = (n) => n.clientWidth > 0 && n.clientHeight > 0
    const arr = [
      ...document.querySelectorAll(
        '.core-filter button,.course-code,.course-trigger,.slot,.prior-term,.panel-heading,.day-row,.pool-row,.group-progress>div',
      ),
    ].filter(visible)
    const overflow = arr
      .filter((n) => n.scrollWidth > n.clientWidth + 2)
      .map((n) => [n.innerText.slice(0, 32), n.clientWidth, n.scrollWidth])
    return { width: innerWidth, body: document.documentElement.scrollWidth, overflow }
  })
  layout.push(findings)
  assert.ok(findings.width >= findings.body, JSON.stringify(findings))
  assert.equal(findings.overflow.length, 0, JSON.stringify(findings))
}
try {
  await page.goto(base)
  await choose('MSAIB', true)
  assert.equal((await list()).length, 13)
  await btn('AI Core', menu).click()
  assert.deepEqual((await list()).sort(), ['IS5542', 'IS6423'])
  await btn('Business Core', menu).click()
  assert.deepEqual((await list()).sort(), ['EF5560', 'MGT6310', 'MKT6614', 'MS6219'])
  await btn('选修', menu).click()
  assert.deepEqual((await list()).sort(), ['IS5413', 'IS5540', 'IS6620', 'IS6640', 'IS6912', 'IS6941'])
  await btn('全部', menu).click()
  await shot('01-课程分组')
  pass('B 学期 2 门 AI Core、4 门 Business Core、6 门选修和 1 门目录外课')
  await go('A')
  await pick('IS5542', 'S01')
  await pick('IS6912', 'D61')
  await btn('保存方案', page.locator('.table-footer')).click()
  await dialog.locator('input').fill('A 学期备选')
  await btn('确认保存', dialog).click()
  await page.locator('.plan-card').waitFor()
  await btn('模拟选课').click()
  await go('B')
  await locked('IS5542', 'A 学期')
  await shot('02-A学期已选')
  await page.locator('.slot-details').first().click()
  assert.ok(await btn('A 学期已选', dialog).isDisabled())
  assert.match(await dialog.innerText(), /AI Core/)
  await close()
  await locked('IS6912', 'A 学期')
  await btn('自动排班').click()
  assert.equal(await dialog.locator('.choice-check').filter({ hasText: 'IS5542' }).count(), 0)
  assert.equal(await dialog.locator('.choice-check').filter({ hasText: 'IS6912' }).count(), 0)
  assert.match(await dialog.innerText(), /已排除.*IS5542/)
  await close()
  pass('A 到 B 禁止跨班、详情入口和自动排班重复选择，时间待定课也拦截')
  await pick('IS6423', 'S01')
  await pick('EF5560', 'SR1')
  await go('S')
  await locked('IS6912', 'A 学期')
  await page.reload()
  await page.locator('.courses .count').waitFor()
  await locked('IS6912', 'A 学期')
  await btn('培养方案').click()
  assert.equal(await dialog.locator('.pool-row .group-ai').count(), 3)
  assert.equal(await dialog.locator('.pool-row .group-business').count(), 6)
  assert.equal(await dialog.locator('.pool-row .group-elective').count(), 13)
  assert.deepEqual(
    await dialog.locator('.group-progress progress').evaluateAll((ns) => ns.map((n) => [n.value, n.max])),
    [
      [6, 9],
      [3, 9],
      [3, 12],
    ],
  )
  await shot('03-培养方案进度')
  await close()
  await btn('学年安排').click()
  await dialog.locator('.term-line').first().waitFor()
  assert.deepEqual(
    await dialog.locator('.goal-grid progress').evaluateAll((ns) => ns.map((n) => [n.value, n.max])),
    [
      [6, 9],
      [3, 9],
      [3, 12],
    ],
  )
  await shot('04-学年安排')
  await close()
  pass('暑期与刷新恢复去重，培养方案和学年安排的三组学分一致')
  await btn('去A 学期调整').click()
  await page.locator('.courses .count').waitFor()
  await open('IS5542')
  await btn('移除 IS5542 S01').click()
  await open('IS6912')
  await btn('移除 IS6912 D61').click()
  await go('B')
  await pick('IS5542', 'S01')
  await go('A')
  await locked('IS5542', 'B 学期')
  await btn('我的方案').click()
  await btn('载入方案').click()
  await dialog.waitFor()
  assert.match(await dialog.innerText(), /无法载入.*|原草稿和存档均已保留/)
  assert.match(await dialog.innerText(), /IS5542/)
  await shot('05-存档冲突保护')
  await btn('知道了', dialog).click()
  assert.equal(await page.locator('.plan-card').count(), 1)
  await btn('模拟选课').click()
  assert.equal(await page.locator('.block:not(.preview)').count(), 0)
  pass('移除后放开、B 到 A 反向拦截、旧备选方案不能覆盖冲突草稿')
  await go('S')
  await pick('IS5940', 'S61')
  await go('A')
  await locked('IS5940', '暑期')
  for (const width of [1440, 1280, 1024, 820, 768, 430, 390, 360, 320]) {
    await measure(width)
    if ([390, 320].includes(width)) await shot('06-小屏-' + width)
  }
  await measure(1440)
  pass('暑期到 A 反向限制，9 档视口组别、班次及跨期提示不溢出')
  await go('B')
  await pick('IS6912', 'D61')
  await go('S')
  await locked('IS6912', 'B 学期')
  await go('B')
  await open('IS6912')
  await btn('移除 IS6912 D61').click()
  await go('S')
  await pick('IS6912', 'D01')
  await go('B')
  await locked('IS6912', '暑期')
  pass('B 与暑期双向限制，取消后可改选')
  await go('A')
  await pick('IS5411', 'C61')
  await btn('加入 IS5411 L61').click()
  assert.deepEqual(await page.locator('.table-footer .numbers strong').allInnerTexts(), ['1', '3'])
  await choose('MSDS1')
  assert.equal(await page.locator('.block:not(.preview)').count(), 0)
  await go('B')
  await open('DSC6017')
  assert.ok(await btn('年级受限 DSC6017 D61').isDisabled())
  await choose('LLM3')
  await btn('培养方案').click()
  assert.equal(await dialog.locator('.pool-row').count(), 76)
  assert.match(await dialog.innerText(), /21 项方向排除说明/)
  await close()
  pass('同课主班与配套班仍能共存；专业隔离、实习年级与法学排除清单有效')
  await choose('MSCBDA2')
  await btn('筛选').click()
  const group = page.getByRole('combobox', { name: '培养方案分组' })
  assert.ok((await group.locator('option').allInnerTexts()).some((t) => t.includes('核心')))
  await measure(390)
  await shot('07-其他专业分组')
  await measure(1440)
  pass('其他专业筛选使用培养方案自己的分组')
  assert.deepEqual(errors, [])
} catch (err) {
  await page.screenshot({ path: resolve(out, engine + '-失败诊断.png') }).catch(() => {})
  throw err
} finally {
  await writeFile(
    resolve(out, engine + '-跨学期回归.json'),
    JSON.stringify({ passed, layout, errors }, null, 2),
  )
  await browser.close()
  await server?.close()
}
