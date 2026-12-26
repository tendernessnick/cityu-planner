/** Exercise an eight-section MSAIB plan in an isolated browser profile. */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { preview } from 'vite'
import { chromium, webkit, firefox } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
const out = resolve(process.env.AUDIT_OUT || '../开发资料/验收/主页升级_20261226')
await mkdir(out, { recursive: true })
const engine = process.argv[2] || 'msedge'
const server = process.env.APP_URL
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 45994, open: false }, logLevel: 'error' })
const url = process.env.APP_URL || server.resolvedUrls.local[0]
const browser =
  engine === 'webkit'
    ? await webkit.launch()
    : engine === 'firefox'
      ? await firefox.launch()
      : await chromium.launch({ channel: engine })
const ctx = await browser.newContext({
  locale: 'zh-CN',
  timezoneId: 'Asia/Hong_Kong',
  viewport: { width: 1528, height: 792 },
  reducedMotion: 'no-preference',
})
const p = await ctx.newPage()
p.setDefaultTimeout(8000)
const report = {
  engine,
  version: browser.version(),
  passed: [],
  failures: [],
  consoleErrors: [],
  network: [],
  overflow: [],
  layout: [],
}
const pass = (msg) => {
  console.log('✓', msg)
  report.passed.push(msg)
}
p.on('pageerror', (e) => report.consoleErrors.push(e.message))
p.on('request', (r) => {
  const u = new URL(r.url())
  if (u.protocol.startsWith('http') && u.origin !== new URL(url).origin) report.network.push(u.origin)
})
const btn = (name, scope = p) => scope.getByRole('button', { name, exact: true })
const guide = btn('使用说明'),
  dialog = p.getByRole('dialog')
const row = (code) => p.locator('.course-trigger').filter({ hasText: code }).first()
const search = p.getByRole('textbox', { name: '搜索课程' })
const strip = p.locator('section.credit-strip')
const groupValues = () => strip.locator('.credit-fraction').allInnerTexts()
const opening = async (code) => {
  await search.fill(code)
  await row(code).waitFor()
  if ((await row(code).getAttribute('aria-expanded')) !== 'true') await row(code).click()
}
const add = async (code, label) => {
  await opening(code)
  await btn('加入 ' + code + ' ' + label).click()
  if (await dialog.isVisible()) throw Error('unexpected dialog ' + (await dialog.innerText()))
  await btn('移除 ' + code + ' ' + label).waitFor()
}
const close = async () => {
  await p.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
}
const select = async (id, first = false) => {
  if (!first) await p.locator('.heading-switch').click()
  const scope = first ? p : dialog
  await scope.getByRole('textbox', { name: '搜索专业' }).fill(id)
  await scope.locator('.programme-row').first().click()
  await p.locator('.courses .count').waitFor()
  await strip.waitFor()
}
const go = async (name) => {
  await btn(name).click()
  await p.locator('.courses .count').waitFor()
  await strip.waitFor()
}
const settle = async () => {
  await p.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    )
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
}
async function snap(label) {
  await p.mouse.move(4, 3)
  // A toast may expire during Firefox's click retry. Never race auto-dismiss for a screenshot.
  if (!(await dialog.isVisible())) await p.locator('.toast').waitFor({ state: 'hidden', timeout: 10000 })
  await settle()
  await p.screenshot({ path: resolve(out, engine + '-' + label + '.png') })
}
async function at(width, height, label) {
  await p.setViewportSize({ width, height })
  await settle()
  const r = await p.evaluate(() => {
    const elements = [
      ...document.querySelectorAll(
        '.topbar,.header-actions,.intro,.context,.term-controls,.credit-strip,.credit-summary,.credit-meters,.credit-part,.credit-label,.credit-amount,.credit-line,.credit-breakdown,.credit-by-term,.credit-shortfall,.credit-by-term button,.visual-switch,.guide-entry,.modal-head,.modal-footer,.day-row,.table-heading,.table-footer,.core-filter button,.mobile-actions,.course-code,.quick-start li,.panel-heading',
      ),
    ].filter((n) => n.clientWidth > 0 && n.clientHeight > 0)
    const cuts = elements
      .filter((n) => n.scrollWidth > n.clientWidth + 2 || n.scrollHeight > n.clientHeight + 3)
      .map((n) => [
        n.className || n.tagName,
        n.innerText?.slice(0, 40),
        n.clientWidth,
        n.scrollWidth,
        n.clientHeight,
        n.scrollHeight,
      ])
    const box = (k) => {
      const n = document.querySelector(k)
      if (!n) return null
      const r = n.getBoundingClientRect()
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
    }
    const clips = [...document.querySelectorAll('.block:not(.preview):not(.short)')]
      .filter((n) => n.clientWidth && n.scrollHeight > n.clientHeight + 2)
      .map((n) => [n.innerText.slice(0, 12), n.clientHeight, n.scrollHeight])
    return {
      width: innerWidth,
      height: innerHeight,
      bodyWidth: document.documentElement.scrollWidth,
      bodyHeight: document.documentElement.scrollHeight,
      strip: box('.credit-strip'),
      panels: box('.workspace'),
      foot: box('.mobile-actions'),
      cuts,
      clips,
    }
  })
  report.layout.push({ label, ...r })
  if (r.cuts.length || r.bodyWidth > r.width + 1 || r.clips.length) report.overflow.push({ label, ...r })
  if (label) await snap(label)
}
try {
  await p.goto(url)
  await strip.waitFor()
  await p.locator('.block').first().waitFor()
  await at(1440, 900, '01-初始主页')
  assert.match(await strip.innerText(), /示例/)
  assert.deepEqual(await groupValues(), ['6 / 9', '3 / 9', '6 / 12'])
  pass('未选择专业的 MSAIB 示例与个人数据分离')
  await select('MSAIB', true)
  assert.deepEqual(await groupValues(), ['0 / 9', '0 / 9', '0 / 12'])
  await go('A 学期')
  for (const [code, s] of [
    ['IS5113', 'S61'],
    ['MS5215', 'CA2'],
    ['EF5560', 'S61'],
    ['IS6400', 'S01'],
    ['IS6335', 'S63'],
  ])
    await add(code, s)
  assert.deepEqual(await groupValues(), ['3 / 9', '6 / 9', '6 / 12'])
  await go('B 学期')
  for (const [code, s] of [
    ['IS5542', 'S02'],
    ['IS6423', 'S61'],
    ['MS6219', 'CB2'],
  ])
    await add(code, s)
  await row('MS6219').click()
  await search.fill('')
  await p.mouse.move(5, 6)
  assert.deepEqual(await groupValues(), ['9 / 9', '9 / 9', '6 / 12'])
  assert.match(await strip.innerText(), /24 \/ 30/)
  assert.match(await strip.innerText(), /还差 6 学分/)
  assert.equal(await strip.locator('.complete').count(), 2)
  pass('MSAIB 8 个测试班次与 24 / 30、9 / 9、9 / 9、6 / 12 精确匹配')
  await at(1528, 792, '02-学年进度')
  await at(1440, 900, '03-选课主页')
  await strip.locator('.credit-summary').click()
  await dialog.locator('.term-line').first().waitFor()
  assert.deepEqual(
    await dialog.locator('.goal-grid progress').evaluateAll((ns) => ns.map((n) => [n.value, n.max])),
    [
      [9, 9],
      [9, 9],
      [6, 12],
    ],
  )
  await snap('04-学年明细')
  await close()
  await strip.locator('.tone-elective').click()
  assert.equal(await p.locator('.course-row').count(), 6)
  await strip.locator('.tone-ai').click()
  assert.equal(await p.locator('.course-row').count(), 2)
  await strip.locator('.tone-business').click()
  assert.equal(await p.locator('.course-row').count(), 4)
  await btn('全部', p.getByRole('group', { name: '课程类别' })).click()
  pass('点击分组切换课程，点击合计打开学年明细')
  await guide.click()
  await dialog.waitFor()
  await snap('05-使用说明')
  await close()
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1280, 720],
    [1024, 768],
    [961, 680],
    [960, 820],
    [820, 850],
    [721, 840],
    [680, 765],
    [581, 780],
    [580, 780],
    [430, 880],
    [416, 850],
    [390, 844],
    [375, 812],
    [360, 760],
    [320, 680],
  ]) {
    await at(width, height, [1366, 1280, 961, 390, 320].includes(width) ? '06-宽度' + width : '')
  }
  await at(390, 844, '07-手机主页')
  await btn('课表 · 3').click()
  await at(390, 844, '08-手机课表')
  await strip.locator('.tone-elective').click()
  await search.waitFor()
  assert.equal(await p.locator('.course-row').count(), 6)
  await at(390, 844, '09-手机选修')
  await guide.click()
  await at(390, 844, '10-手机说明')
  await close()
  await at(1440, 900, '')
  await btn('全部', p.getByRole('group', { name: '课程类别' })).click()
  await add('MGT6310', 'S64')
  assert.deepEqual(await groupValues(), ['9 / 9', '12 / 9', '6 / 12'])
  assert.match(await strip.innerText(), /24 \/ 30/)
  await btn('移除 MGT6310 S64').click()
  await add('IS6924', 'S61')
  assert.match(await strip.innerText(), /24 \/ 30/)
  await btn('移除 IS6924 S61').click()
  await add('IS6640', 'S01')
  await add('IS6620', 'S01')
  await row('IS6620').click()
  await search.fill('')
  assert.match(await strip.innerText(), /分组学分已达标/)
  await snap('11-学分满足')
  await p.reload()
  await strip.waitFor()
  assert.deepEqual(await groupValues(), ['9 / 9', '9 / 9', '12 / 12'])
  await go('暑期')
  assert.deepEqual(await groupValues(), ['9 / 9', '9 / 9', '12 / 12'])
  pass('额外开放与超额不抵扣，达到三组目标，刷新和切换暑期进度不变')
  await go('B 学期')
  await select('MSDS1')
  assert.deepEqual(await groupValues(), ['0 / 15', '0 / 15'])
  await add('DSC6001', 'C61')
  await at(1366, 768, '12-数据科学')
  await guide.click()
  assert.match(await dialog.innerText(), /核心课 15 学分、选修课 15 学分/)
  assert.doesNotMatch(await dialog.innerText(), /AI Core/)
  await close()
  await select('MAGBM')
  assert.deepEqual(await groupValues(), ['0 / 24', '0 / 3', '0 / 3'])
  await strip.locator('.is-core-elective').click()
  const shownCodes = async () =>
    (await p.locator('.course-trigger .course-code strong').allTextContents()).sort()
  assert.deepEqual(await shownCodes(), ['IS5542', 'MGT6324'])
  await strip.locator('.tone-elective:not(.is-core-elective)').click()
  assert.deepEqual(await shownCodes(), ['IS6200', 'MGT6202', 'MGT6310', 'MGT6532'])
  await at(390, 844, '16-核心选修')
  await at(1366, 768, '')
  await select('MSBME1')
  assert.deepEqual(await groupValues(), ['0 / 30'])
  await at(320, 680, '')
  await at(1366, 768, '')
  pass('说明匹配当前专业，核心选修单独筛选，单一组别正确展示')
  await select('MSPACG')
  assert.equal((await groupValues()).length, 0)
  await at(1366, 768, '13-复杂分流')
  await at(390, 844, '14-分流手机')
  await at(320, 680, '15-分流小屏')
  await at(1440, 900, '')
  pass('多方向项目显示三学期明细与培养方案入口')
  const motion = () =>
    p.evaluate(() => [
      document.querySelector('.birds').getBoundingClientRect().left,
      document.querySelector('.ferry-route').getBoundingClientRect().left,
      document
        .querySelector('.harbour')
        .getAnimations({ subtree: true })
        .filter((a) => a.playState === 'running').length,
    ])
  const v1 = await motion()
  await p.evaluate(
    () =>
      new Promise((done) => {
        let n = 0
        const next = () => {
          if (++n >= 14) done()
          else requestAnimationFrame(next)
        }
        next()
      }),
  )
  const v2 = await motion()
  report.motion = [v1, v2]
  assert.ok(Math.abs(v1[0] - v2[0]) > 0.3 && Math.abs(v1[1] - v2[1]) > 0.3 && v1[2] > 3)
  const cursors = () =>
    p.evaluate(() =>
      ['body', '.guide-entry', '.input-wrap input'].map(
        (s) => getComputedStyle(document.querySelector(s)).cursor,
      ),
    )
  const cur = await cursors()
  const fine = await p.evaluate(() => matchMedia('(hover:hover) and (pointer:fine)').matches)
  report.cursor = cur.map((c) => c.slice(0, 45))
  if (fine) {
    assert.match(cur[0], /url\(/)
    assert.match(cur[1], /url\(/)
    assert.notEqual(cur[0], cur[1])
    assert.equal(cur[2], 'text')
  }
  await guide.click()
  const sw = (name) => dialog.getByRole('switch', { name })
  await sw('动态海港').click()
  if (fine) await sw('海鸥光标').click()
  await close()
  assert.equal((await motion())[2], 0)
  if (fine) assert.doesNotMatch((await cursors())[0], /url\(/)
  await p.reload()
  await strip.waitFor()
  assert.equal((await motion())[2], 0)
  await guide.click()
  await sw('动态海港').click()
  if (fine) await sw('海鸥光标').click()
  await close()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.locator('.harbour.is-still').waitFor({ state: 'attached' })
  assert.equal((await motion())[2], 0)
  pass('天空与船舶在无鼠标输入时移动，显示设置可关闭并记忆，减少动效自动生效')
  if (engine === 'chrome' || engine === 'msedge') {
    await select('MSAIB')
    const ax = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    report.axe = ax.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) }))
    await guide.click()
    const help = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    report.helpAxe = help.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) }))
    await close()
  }
  assert.deepEqual(report.consoleErrors, [])
  assert.deepEqual(report.network, [])
  console.log('layout', JSON.stringify(report.overflow).slice(0, 2600), 'axe', report.axe, report.helpAxe)
  assert.deepEqual(report.overflow, [])
  if (report.axe) assert.deepEqual(report.axe, [])
  if (report.helpAxe) assert.deepEqual(report.helpAxe, [])
} catch (e) {
  report.failures.push(e.stack)
  await p.screenshot({ path: resolve(out, engine + '-异常.png') }).catch(() => {})
  throw e
} finally {
  await writeFile(resolve(out, engine + '-主页检查.json'), JSON.stringify(report, null, 2))
  await browser.close()
  await server?.close()
}
