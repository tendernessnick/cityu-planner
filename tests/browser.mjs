/** Black-box tests against the built site. All storage is an isolated browser context. */
import { resolve } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import AxeBuilder from '@axe-core/playwright'
const out = resolve('../开发资料/验收'),
  browsers = resolve('../开发资料/缓存/浏览器')
if (existsSync(browsers) && !process.env.PLAYWRIGHT_BROWSERS_PATH)
  process.env.PLAYWRIGHT_BROWSERS_PATH = browsers
const { chromium, webkit, firefox } = await import('playwright')
await mkdir(resolve(out, '下载测试'), { recursive: true })
const requested = process.argv.slice(2)
const targets = requested.length ? requested : ['chrome']
const server = process.env.APP_URL
  ? null
  : await preview({
      preview: { port: 45981, host: '127.0.0.1', strictPort: false, open: false },
      logLevel: 'error',
    })
const url = process.env.APP_URL || server.resolvedUrls.local[0]
const read = async (f) => JSON.parse(await readFile(f, 'utf8'))
const fixture = await read(resolve('tests/fixtures/aims-paste.json'))
const summary = []
const issues = []
const assertVisible = async (locator) => locator.first().waitFor({ state: 'visible', timeout: 6500 })
const snap = async (page, name) => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  await page.screenshot({ path: resolve(out, name + '.png'), animations: 'disabled' })
}
async function measure(page, name) {
  const result = await page.evaluate(() => {
    const visible = (n) => n.getBoundingClientRect().width > 0 && n.getBoundingClientRect().height > 0
    const list = Array.from(
      document.querySelectorAll(
        'h1,h2,.modal-head,.modal-footer,.term-controls,.table-tools,.foot-summary,.course-code,.header-actions,.shell,.topbar,.table-heading,.mobile-actions,.nav,.panel-heading,.day-row,.course-trigger,.programme-row,.plan-card,.field-grid,.slot,.mode',
      ),
    )
    return {
      width: innerWidth,
      doc: document.documentElement.scrollWidth,
      overflow: list
        .filter((n) => visible(n) && n.scrollWidth > n.clientWidth + 3)
        .map((n) => [n.className || n.tagName, n.clientWidth, n.scrollWidth])
        .slice(0, 8),
    }
  })
  if (result.doc > result.width + 1 || result.overflow.length) issues.push({ layout: name, ...result })
}
async function run(engine) {
  const wb = engine === 'webkit' ? webkit : engine === 'firefox' ? firefox : chromium
  const browser = await wb.launch({ headless: true, ...(wb === chromium ? { channel: engine } : {}) })
  const record = { engine, version: browser.version(), passed: [], external: [], errors: [] }
  const pass = (s) => {
    record.passed.push(s)
    console.log('✓', engine, s)
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    locale: 'zh-CN',
    acceptDownloads: true,
  })
  const p = await context.newPage()
  p.setDefaultTimeout(7000)
  const button = (name, parent = p) => parent.getByRole('button', { name, exact: true })
  const dialog = p.getByRole('dialog')
  const search = p.getByRole('textbox', { name: '搜索课程' })
  const loader = async (code, label) => {
    await search.fill(code)
    const row = p.locator('.course-trigger').filter({ hasText: code }).first()
    await assertVisible(row)
    if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click()
    if (label) await button(label).click()
  }
  const close = async () => {
    await p.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  const snapshot = async (name) => snap(p, engine + '-' + name)
  const urls = []
  p.on('request', (req) => {
    const u = new URL(req.url())
    if (u.origin !== new URL(url).origin && !['data:', 'blob:'].includes(u.protocol))
      record.external.push(u.origin)
    if (u.pathname.includes('/profiles/')) urls.push(u.pathname)
  })
  p.on('pageerror', (e) => record.errors.push(e.message))
  try {
    await p.goto(url)
    await assertVisible(p.locator('.programme-row'))
    await assertVisible(p.locator('.block'))
    assert.equal(await p.locator('.programme-row').count(), 65)
    assert.equal(urls.length, 0)
    await measure(p, engine + '-初始页')
    await snapshot('01-专业选择')
    pass('首屏 65 个授课型项目，不请求任何专业课表')
    const q = p.getByRole('textbox', { name: '搜索专业' })
    await q.fill('商業人工智能')
    assert.equal(await p.locator('.programme-row').count(), 1)
    await q.fill('P85')
    assert.match(await p.locator('.programme-row').first().innerText(), /商业人工智能/)
    await q.fill('MSAIB')
    await p.locator('.programme-row').first().click()
    await assertVisible(p.locator('.course-row'))
    assert.equal(await p.locator('.course-row').count(), 13)
    assert.equal(await p.locator('.block').count(), 0)
    assert.equal(urls.length, 1)
    assert.ok(urls[0].endsWith('MSAIB/202702.json'))
    pass('繁体、招生编号和专业代码检索，按需读取 MSAIB，空白起排')
    await loader('IS6423')
    assert.equal(await p.locator('.slot').count(), 3)
    await assertVisible(p.getByText('余 34 / 115', { exact: true }))
    await button('加入 IS6423 S01').click()
    await assertVisible(p.locator('.block').filter({ hasText: 'IS6423' }))
    if (engine === 'chrome') {
      const ax = await new AxeBuilder({ page: p })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      const v = ax.violations.map((x) => ({
        id: x.id,
        qty: x.nodes.length,
        examples: x.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
      }))
      await writeFile(resolve(out, '可访问性-开班.json'), JSON.stringify(v, null, 2))
      if (v.length) issues.push({ accessibility: v })
    }
    await button('换班 IS6423 S02').click()
    assert.match(await p.locator('.block:not(.preview)').first().innerText(), /S02/)
    assert.equal(await p.locator('.block:not(.preview)').count(), 1)
    await p.reload()
    await assertVisible(p.locator('.block'))
    assert.match(await p.locator('.block').first().innerText(), /S02/)
    pass('只显示允许的 3 个班次、容量与余位、换班和刷新恢复')
    await loader('IS6620', '加入 IS6620 S03')
    await assertVisible(dialog)
    assert.match(await dialog.innerText(), /冲突/)
    await button('暂时加入').click()
    await button('保存方案', p.locator('.table-footer')).click()
    await assertVisible(dialog)
    assert.equal(await button('确认保存', dialog).isDisabled(), true)
    await close()
    await loader('IS6620', '换班 IS6620 S02')
    await loader('IS6640', '加入 IS6640 S01')
    await loader('MS6219', '加入 MS6219 CP2')
    await loader('IS5542', '加入 IS5542 S01')
    await search.fill('')
    await p.mouse.move(10, 10)
    await assertVisible(p.locator('.course-row').nth(4))
    assert.equal(await p.locator('.block:not(.preview)').count(), 5)
    assert.equal(await p.locator('.table-footer .numbers strong').nth(1).innerText(), '15')
    await snapshot('02-模拟选课')
    await measure(p, engine + '-选课页')
    pass('冲突阻拦、换班消除、5 门 15 学分')
    await button('自动排班').click()
    await assertVisible(dialog)
    await button('比较排法', dialog).click()
    await assertVisible(dialog.locator('.suggestion'))
    await snapshot('08-自动排班')
    await button('应用到草稿', dialog).click()
    await assertVisible(button('撤销'))
    assert.equal(await p.locator('.block.clash').count(), 0)
    await button('撤销').click()
    assert.equal(await p.locator('.block:not(.preview)').count(), 5)
    pass('自动排班生成无冲突组合，可撤销并保留原草稿')
    await button('列表').click()
    await assertVisible(p.locator('.agenda-data'))
    assert.equal(await p.locator('.agenda-data').count(), 5)
    await button('周视图').click()
    await p.getByRole('combobox', { name: '查看教学周' }).selectOption({ index: 1 })
    await p.getByRole('combobox', { name: '查看教学周' }).selectOption({ index: 0 })
    await p.locator('.block').filter({ hasText: 'IS6423' }).click()
    await assertVisible(dialog)
    assert.match(await dialog.innerText(), /15097/)
    await snapshot('03-班次详情')
    await close()
    pass('列表、教学周和班次详情')
    await button('保存方案', p.locator('.table-footer')).click()
    await dialog.locator('input').fill('我的 B 学期')
    await button('确认保存', dialog).click()
    await assertVisible(p.locator('.plan-card'))
    assert.match(await p.locator('.plan-card').innerText(), /我的 B 学期/)
    await button('导出', p.locator('.plan-card')).click()
    await assertVisible(dialog)
    await snapshot('04-导出')
    if (engine === 'chrome' || engine === 'msedge') {
      for (const [label, ext] of [
        ['课表图片', 'png'],
        ['日历文件', 'ics'],
        ['班次明细', 'csv'],
      ]) {
        const button = dialog.locator('button').filter({ hasText: label }).first()
        const event = p.waitForEvent('download', { timeout: 17000 })
        await button.click()
        const file = await event
        assert.ok(file.suggestedFilename().endsWith('.' + ext))
        const saved = resolve(out, '下载测试', engine + '-方案.' + ext)
        await file.saveAs(saved)
        const bytes = await readFile(saved)
        if (ext === 'ics') {
          assert.match(bytes.toString(), /END:VCALENDAR/)
          assert.equal((bytes.toString().match(/BEGIN:VEVENT/g) || []).length, 5)
        }
        if (ext === 'csv') {
          assert.match(bytes.toString(), /15097/)
          assert.match(bytes.toString(), /IS6640/)
        }
        if (ext === 'png') assert.ok(bytes.byteLength > 18000)
      }
      if (engine === 'chrome') {
        await p.emulateMedia({ media: 'print' })
        await p.pdf({
          path: resolve(out, '下载测试/打印效果.pdf'),
          format: 'A4',
          landscape: true,
          preferCSSPageSize: true,
        })
        await p.emulateMedia({ media: 'screen' })
      }
    }
    await close()
    await button('载入方案').click()
    await assertVisible(p.locator('.block'))
    pass('方案存档与重新载入' + (wb === chromium ? '，下载 PNG、CSV、ICS' : ''))
    await button('A 学期').click()
    await assertVisible(p.locator('.course-row'))
    assert.equal(await p.locator('.block').count(), 0)
    await loader('IS5411', '加入 IS5411 C61')
    await button('加入 IS5411 L61').click()
    assert.equal(await p.locator('.block:not(.preview)').count(), 2)
    assert.deepEqual(await p.locator('.table-footer .numbers strong').allInnerTexts(), ['1', '3'])
    await button('暑期').click()
    await assertVisible(p.locator('.course-row'))
    await loader('IS6912', '加入 IS6912 D01')
    await assertVisible(p.locator('.unknown-line'))
    await button('B 学期').click()
    await assertVisible(p.locator('.block'))
    assert.equal(await p.locator('.block').count(), 5)
    pass('A、B、暑期隔离，主课与零学分实验班并存，待定不占格')
    await button('学年安排').click()
    await assertVisible(dialog.locator('.term-line'))
    assert.equal(await dialog.locator('.term-line').count(), 3)
    assert.equal(await dialog.locator('.goal-grid progress').count(), 3)
    assert.match(await dialog.innerText(), /21 学分/)
    await snapshot('09-学年安排')
    if (wb === chromium) {
      for (const [name, ext] of [
        ['学年长图', 'png'],
        ['日历', 'ics'],
        ['明细表', 'csv'],
      ]) {
        const event = p.waitForEvent('download', { timeout: 18000 })
        await button(name, dialog).click()
        const file = await event
        const dest = resolve(out, '下载测试', engine + '-学年.' + ext)
        await file.saveAs(dest)
        const text = await readFile(dest)
        if (ext === 'csv')
          for (const t of ['202609', '202702', '202706']) assert.ok(text.toString().includes(t))
        if (ext === 'ics') assert.equal((text.toString().match(/BEGIN:VEVENT/g) || []).length, 7)
        if (ext === 'png') assert.ok(text.length > 100000)
      }
    }
    await close()
    pass('全学年汇总、分组学分及当年安排导出')
    await button('导入数据').click()
    await assertVisible(dialog)
    const area = dialog.locator('textarea')
    await area.fill('Course Code,CRN,Section,Capacity,Available\nIS6423,15097,S02,20,50')
    await button('识别课程', dialog).click()
    await assertVisible(dialog.getByRole('alert'))
    assert.match(await dialog.getByRole('alert').innerText(), /余位超过容量/)
    await area.fill(fixture[0])
    await button('识别课程', dialog).click()
    await assertVisible(dialog.getByText('确认本机导入'))
    assert.match(await dialog.innerText(), /2 个班次/)
    await button('确认导入').click()
    await assertVisible(p.locator('.course-row'))
    await loader('IS6423')
    assert.equal(await p.locator('.slot').count(), 3)
    pass('错误导入整批拒绝，真实 AIMS 整页导入及专业二次过滤')
    await button('导入数据').click()
    await assertVisible(dialog)
    await button('上传文件', dialog).click()
    await dialog.locator('input[type=file]').setInputFiles(resolve('public/section-template.xlsx'))
    await assertVisible(dialog.getByRole('alert'))
    assert.match(await dialog.getByRole('alert').innerText(), /没有可导入/)
    await dialog.locator('input[type=file]').setInputFiles(resolve('tests/fixtures/template-filled.xlsx'))
    await assertVisible(button('确认导入', dialog))
    await button('确认导入', dialog).click()
    await loader('TEST5001')
    await assertVisible(p.getByText('已满 / 80', { exact: true }))
    await button('查看详情', p.locator('.slot').first()).click()
    await assertVisible(dialog)
    const sheetInfo = await dialog.innerText()
    for (const expected of [
      '19:00–21:50',
      '2027-01-11',
      '2027-04-17',
      '2026-12-26 14:30',
      '1.5',
      '周二、周四',
    ])
      assert.ok(sheetInfo.includes(expected), sheetInfo)
    await close()
    pass('Excel 空模板阻拦和填表回读，原生日期和时分、复合星期与满额保留')
    await button('导入数据').click()
    await assertVisible(dialog)
    await button('上传文件', dialog).click()
    const csv =
      'Term,Course Code,Course Title,CRN,Section,Credit,Day,Time,Capacity,Available,Room\n202702,DEMO5001,课程导入测试,99991,S01,1.5,U,13:00 - 14:50,30,5,LAB'
    await dialog
      .locator('input[type=file]')
      .setInputFiles({ name: 'fixture.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await assertVisible(button('确认导入', dialog))
    await button('确认导入', dialog).click()
    await loader('DEMO5001', '加入 DEMO5001 S01')
    await assertVisible(p.locator('.day-row').getByText('周日'))
    assert.equal(await p.locator('.table-footer .numbers strong').nth(1).innerText(), '16.5')
    await p.reload()
    await assertVisible(p.locator('.block').filter({ hasText: 'DEMO5001' }))
    pass('文件导入、个人覆盖层持久化、周日及小数学分')
    await p.locator('.heading-switch').click()
    await assertVisible(dialog)
    await dialog.getByRole('textbox', { name: '搜索专业' }).fill('MSDS1')
    await dialog.locator('.programme-row').first().click()
    await assertVisible(p.locator('.course-row'))
    assert.match(await p.locator('.intro h1').innerText(), /数据科学/)
    assert.equal(await p.locator('.block').count(), 0)
    await search.fill('DEMO5001')
    assert.equal(await p.locator('.course-row').count(), 0)
    await loader('DSC6001', '加入 DSC6001 C61')
    await assertVisible(p.locator('.block'))
    await p.locator('.heading-switch').click()
    for (const key of ['CS3/M', 'MPhil', '哲学硕士', '博士']) {
      await dialog.getByRole('textbox', { name: '搜索专业' }).fill(key)
      assert.equal(await dialog.locator('.programme-row').count(), 0)
    }
    assert.equal(
      urls.some((s) => s.includes('_M/')),
      false,
    )
    pass('只显示授课型硕士，跨专业导入和草稿隔离')
    await dialog.getByRole('textbox', { name: '搜索专业' }).fill('MSPACG')
    await dialog.locator('.programme-row').first().click()
    await assertVisible(p.locator('.course-trigger').filter({ hasText: 'AC5512' }))
    await assertVisible(p.locator('.course-trigger').filter({ hasText: 'AC6533' }))
    await button('设置专业及分流').click()
    await assertVisible(dialog)
    const hint = await dialog.innerText()
    assert.ok(hint.includes('PA') && hint.includes('CG'))
    await dialog.getByLabel('分流（Stream）').fill('PA')
    await button('使用此专业', dialog).click()
    await assertVisible(p.locator('.course-trigger').filter({ hasText: 'AC5512' }))
    assert.equal(await p.locator('.course-trigger').filter({ hasText: 'AC6533' }).count(), 0)
    await button('设置专业及分流').click()
    await dialog.getByLabel('分流（Stream）').fill('CG')
    await button('使用此专业', dialog).click()
    await assertVisible(p.locator('.course-trigger').filter({ hasText: 'AC6533' }))
    assert.equal(await p.locator('.course-trigger').filter({ hasText: 'AC5512' }).count(), 0)
    pass('专业会计 PA、CG 两个分流按实际限制互相切换')
    await p.locator('.heading-switch').click()
    await dialog.getByRole('combobox', { name: '入学学年' }).selectOption('2027')
    await dialog.getByRole('textbox', { name: '搜索专业' }).fill('P100')
    await dialog.locator('.programme-row').first().click()
    await assertVisible(p.locator('.courses .notice'))
    assert.match(await p.locator('.courses .notice').innerText(), /待公布/)
    assert.ok(!urls.some((x) => x.includes('/2027/')))
    await button('导入数据').click()
    await dialog
      .locator('textarea')
      .fill(
        'Term,Course Code,CRN,Section,Credit,Day,Time,Room,Available,Capacity,WEB,Level\n202709,TEST5823,99941,C01,3,R,10:00 - 12:50,LAB,10,60,Y,P',
      )
    await button('识别课程', dialog).click()
    await button('确认导入', dialog).click()
    await loader('TEST5823', '加入 TEST5823 C01')
    await assertVisible(p.locator('.block').filter({ hasText: 'TEST5823' }))
    await button('导入数据').click()
    await button('撤销本学期个人导入', dialog).click()
    await button('撤销导入', dialog).click()
    await assertVisible(p.locator('.banner').getByText('移除失效项'))
    await p.getByText('移除失效项').click()
    await assertVisible(p.locator('.courses .notice'))
    pass('下一届招生项目不加载往年课表')
    await p.locator('.heading-switch').click()
    await dialog.getByRole('combobox', { name: '入学学年' }).selectOption('2026')
    await dialog.getByRole('textbox', { name: '搜索专业' }).fill('MSAIB')
    await dialog.locator('.programme-row').first().click()
    await assertVisible(p.locator('.block').filter({ hasText: 'IS6423' }))
    assert.equal(await p.locator('.block').count(), 6)
    await button('使用说明').click()
    await assertVisible(dialog)
    await button('清除本机方案与导入数据', dialog).click()
    await button('全部清除', dialog).click()
    await assertVisible(p.locator('.programme-row'))
    await p.reload()
    await assertVisible(p.locator('.programme-row'))
    await button('我的方案').click()
    await assertVisible(p.getByText('还没有保存方案'))
    pass('清除测试浏览器的所有本机数据，刷新后存档为空')
    await button('模拟选课').click()
    await assertVisible(p.locator('.programme-row'))
    if (engine === 'chrome') {
      const axe = await new AxeBuilder({ page: p })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      const violations = axe.violations.map((x) => ({
        id: x.id,
        impact: x.impact,
        qty: x.nodes.length,
        examples: x.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
      }))
      await writeFile(resolve(out, '可访问性-首页.json'), JSON.stringify(violations, null, 2))
      console.log(
        'axe',
        violations.map((v) => [v.id, v.qty]),
      )
      if (violations.length) issues.push({ accessibility: violations })
    }
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1280, 800],
      [1024, 768],
      [820, 1000],
      [430, 932],
      [390, 844],
      [360, 800],
      [320, 690],
    ]) {
      await p.setViewportSize({ width, height })
      await measure(p, engine + width + '-首页')
      if (width < 961) {
        await button('示例课表', p.locator('.mobile-actions')).click()
        await assertVisible(p.locator('.block'))
        await measure(p, engine + width + '-移动课表')
        if (width === 390) await snapshot('05-手机课表')
        await button('选择专业', p.locator('.mobile-actions')).click()
      }
    }
    await p.setViewportSize({ width: 390, height: 844 })
    await p.locator('.programme-row').first().click()
    await assertVisible(p.locator('.course-row'))
    await loader('IS6423', '加入 IS6423 S01')
    await button('课表 · 1', p.locator('.mobile-actions')).click()
    await assertVisible(p.locator('.block'))
    await p.locator('.block').first().click()
    await assertVisible(dialog)
    await measure(p, engine + '-手机详情')
    await snapshot('06-手机班次')
    await close()
    await button('保存方案', p.locator('.mobile-actions')).click()
    await button('确认保存', dialog).click()
    await assertVisible(p.locator('.plan-card'))
    await snapshot('07-手机方案')
    pass('9 档视口、手机选班、详情和保存')
    assert.deepEqual(record.external, [])
    assert.deepEqual(record.errors, [])
    pass('无额外外部请求或未捕获脚本错误')
  } catch (e) {
    console.error('失败', engine, e.message.slice(0, 950))
    record.failure = String(e.stack).slice(0, 1600)
    await snapshot('失败页面').catch(() => {})
    issues.push({ engine, failure: record.failure, errors: record.errors })
  } finally {
    summary.push(record)
    await context.close()
    await browser.close()
  }
}
try {
  for (const engine of targets) await run(engine)
} finally {
  await server?.close()
  await writeFile(
    resolve(out, '浏览器验收-' + targets.join('-') + '.json'),
    JSON.stringify({ summary, issues }, null, 2),
  )
}
console.log(
  '验收问题',
  issues.length,
  issues.slice(0, 4).map((x) => x.layout || x.engine || 'axe'),
)
if (issues.length) process.exitCode = 1
