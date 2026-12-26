import { chromium } from 'playwright'
import { preview } from 'vite'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
const s = await preview({ preview: { host: '127.0.0.1', port: 45984, open: false }, logLevel: 'error' })
const out = resolve('../开发资料/验收/使用图示')
await mkdir(out, { recursive: true })
const b = await chromium.launch({ headless: true, channel: 'msedge' })
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' })
p.setDefaultTimeout(6000)
const button = (name, scope = p) => scope.getByRole('button', { name, exact: true })
const dialog = p.getByRole('dialog')
async function photo(name, el) {
  await p.mouse.move(3, 3)
  await p.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    )
  })
  if (!(await dialog.isVisible())) await p.locator('.toast').waitFor({ state: 'hidden', timeout: 10000 })
  await p.mouse.move(4, 4)
  await (el ?? p).screenshot({ path: resolve(out, name + '.png'), animations: 'disabled' })
}
try {
  await p.goto(s.resolvedUrls.local[0])
  await p.locator('.block').first().waitFor()
  await photo('a-首页')
  await p.setViewportSize({ width: 390, height: 844 })
  await photo('b-手机专业')
  await button('示例课表', p.locator('.mobile-actions')).click()
  await photo('c-手机课表')
  await p.setViewportSize({ width: 1440, height: 900 })
  await button('用示例试排', p.locator('.table-footer')).click()
  await p.locator('.course-trigger').filter({ hasText: 'IS6423' }).click()
  await p.locator('.slot').first().waitFor()
  await photo('d-排课')
  await button('查看详情', p.locator('.slot').first()).click()
  await photo('e-班次', dialog)
  await p.keyboard.press('Escape')
  await button('导入数据').click()
  const samples = JSON.parse(await readFile('tests/fixtures/aims-paste.json', 'utf8'))
  await dialog.locator('textarea').fill(samples[0])
  await button('识别课程', dialog).click()
  await dialog.getByText('确认本机导入').waitFor()
  await photo('f-导入', dialog)
  await p.keyboard.press('Escape')
  await button('自动排班').click()
  await photo('g-排班条件', dialog)
  await button('比较排法', dialog).click()
  await dialog.locator('.suggestion').first().waitFor()
  await photo('h-组合', dialog)
  await p.keyboard.press('Escape')
  await button('保存方案', p.locator('.table-footer')).click()
  await photo('i-保存', dialog)
  await button('确认保存', dialog).click()
  await p.locator('.plan-card').first().waitFor()
  await button('导出', p.locator('.plan-card').first()).click()
  await photo('j-导出', dialog)
  await p.keyboard.press('Escape')
  await button('模拟选课').click()
  await p.locator('.heading-switch').click()
  await dialog.getByRole('textbox', { name: '搜索专业' }).fill('MSDS1')
  await dialog.locator('.programme-row').first().click()
  await p.locator('.course-row').first().waitFor()
  await button('自动排班').click()
  const available = dialog.locator('.choice-check:not(.disabled)')
  await available.first().waitFor()
  for (const code of ['DSC6001', 'DSC6003', 'CS5487']) {
    const row = available.filter({ hasText: code })
    if (await row.count()) await row.first().click()
  }
  await button('比较排法', dialog).click()
  if (await dialog.locator('.suggestion').count()) await button('应用到草稿', dialog).click()
  else await p.keyboard.press('Escape')
  await photo('k-数据科学')
  console.log('已导出 11 个站内交互示例')
} finally {
  await b.close()
  await s.close()
}
