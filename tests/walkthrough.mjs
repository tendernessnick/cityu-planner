// Record only the built local app in a disposable context. The cursor is for the teaching video only.
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as hold } from 'node:timers/promises'
import { preview } from 'vite'
const out = resolve('../开发资料/缓存/操作录屏')
await mkdir(out, { recursive: true })
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve('../开发资料/缓存/浏览器')
const { chromium } = await import('playwright')
const s = await preview({ preview: { host: '127.0.0.1', port: 45987, open: false }, logLevel: 'error' })
const b = await chromium.launch({ channel: 'msedge', headless: true })
const size = { width: 1440, height: 900 }
const c = await b.newContext({
  locale: 'zh-CN',
  viewport: size,
  deviceScaleFactor: 1,
  recordVideo: { dir: out, size },
})
const p = await c.newPage()
const v = p.video()
const start = performance.now()
const cues = []
const cue = (type, line) => cues.push({ at: (performance.now() - start) / 1000, type, line })
let pos = [548, 157]
const by = (name, root = p) => root.getByRole('button', { name, exact: true })
const dialog = p.getByRole('dialog')
async function point(locator, px = 0.5, py = 0.5, time = 500) {
  await locator.waitFor({ state: 'visible', timeout: 5000 })
  let r = await locator.boundingBox()
  if (!r || r.y < 0 || r.y + r.height > 898) await locator.scrollIntoViewIfNeeded()
  r = await locator.boundingBox()
  const end = [r.x + r.width * px, r.y + r.height * py]
  const t0 = performance.now()
  for (;;) {
    const alpha = Math.min(1, (performance.now() - t0) / time)
    const f = alpha * alpha * (3 - 2 * alpha)
    await p.mouse.move(pos[0] + (end[0] - pos[0]) * f, pos[1] + (end[1] - pos[1]) * f)
    if (alpha === 1) break
    await hold(20)
  }
  pos = end
}
async function click(locator, px, py, time) {
  await point(locator, px, py, time)
  await hold(160)
  await p.mouse.down()
  await hold(115)
  await p.mouse.up()
  await hold(400)
}
await p.addInitScript(() => {
  let cursor
  document.addEventListener(
    'pointermove',
    (e) => {
      const modal = document.querySelector('dialog[open]')
      const box = modal?.getBoundingClientRect()
      if (!cursor) {
        cursor = document.createElement('div')
        cursor.setAttribute('aria-hidden', 'true')
        cursor.style.cssText =
          'position:fixed;z-index:99999;pointer-events:none;width:32px;height:32px;background-position:center;background-size:contain;background-repeat:no-repeat;transform:translate(-2px,-2px);transform-origin:2px 2px;transition:scale .11s;'
      }
      // Browser video omits the native pointer. Mirror the same CSS artwork for the recording.
      const style = getComputedStyle(e.target).cursor
      const actual = style.startsWith('url(') ? style : getComputedStyle(document.body).cursor
      const icon = actual.slice(0, actual.lastIndexOf(')') + 1)
      if (cursor.style.backgroundImage !== icon) cursor.style.backgroundImage = icon
      if (cursor.parentElement !== (modal || document.body)) (modal || document.body).appendChild(cursor)
      cursor.style.position = modal ? 'absolute' : 'fixed'
      cursor.style.left = e.clientX - (box?.x || 0) + 'px'
      cursor.style.top = e.clientY - (box?.y || 0) + 'px'
    },
    true,
  )
  document.addEventListener(
    'pointerdown',
    () => {
      if (cursor) {
        cursor.style.scale = '0.84'
      }
    },
    true,
  )
  document.addEventListener(
    'pointerup',
    () => {
      if (cursor) {
        cursor.style.scale = '1'
      }
    },
    true,
  )
})
try {
  await p.goto(s.resolvedUrls.local[0])
  await p.locator('.block').first().waitFor()
  await p.mouse.move(...pos)
  cue('使用说明', '右上角可查看选课步骤，也能单独关闭背景动效和海鸥光标。')
  await hold(1850)
  await click(by('使用说明'), 0.61, 0.5, 610)
  await dialog.getByRole('switch', { name: '动态海港' }).waitFor()
  await hold(1510)
  await click(by('关闭', dialog), 0.5, 0.5, 400)
  cue('选择专业', '先选入学年份，再按自己的专业代码打开课表。')
  await hold(1370)
  await click(p.locator('.programme-row').filter({ hasText: 'MSAIB' }).first(), 0.73, 0.5, 700)
  await p.locator('.course-row').first().waitFor()
  await hold(680)
  cue('课程分组', '点主页进度条找课。AI Core 和 Business Core 各需 9 学分。')
  const roles = p.getByRole('group', { name: '课程类别' })
  await click(p.locator('.credit-part.tone-ai'), 0.55, 0.5, 450)
  await hold(530)
  await click(p.locator('.credit-part.tone-business'), 0.55, 0.5, 410)
  await hold(560)
  await click(by('全部', roles), 0.5, 0.5, 340)
  cue('查看班次', '展开 IS6423，核对上课时间、教师和剩余名额。')
  await click(p.locator('.course-trigger').filter({ hasText: 'IS6423' }), 0.94, 0.5, 490)
  await hold(600)
  await point(p.locator('.slot').first(), 0.53, 0.35)
  await hold(710)
  cue('加入与换班', '悬停预览时间，点击加入。换班会替换原来的主课。')
  await click(by('加入 IS6423 S01'), 0.6, 0.5, 360)
  await hold(670)
  await by('换班 IS6423 S02').scrollIntoViewIfNeeded()
  await click(by('换班 IS6423 S02'), 0.6, 0.55, 440)
  await hold(750)
  cue('自动排班', '勾选想修的课程，比较满足余位和上课偏好的组合。')
  await click(by('自动排班'), 0.55, 0.5, 600)
  for (const code of ['IS5542', 'EF5560', 'MGT6310', 'MS6219']) {
    const option = dialog.locator('.choice-check').filter({ hasText: code }).locator('input')
    await option.scrollIntoViewIfNeeded()
    await click(option, 0.5, 0.5, 260)
    if (!(await option.isChecked())) throw Error('未勾选 ' + code)
  }
  await click(by('比较排法', dialog), 0.6, 0.55, 550)
  await dialog.locator('.suggestion').first().waitFor()
  cue('比较方案', '排法按偏好排序，确认班次后再应用到个人草稿。')
  await hold(1150)
  if ((await dialog.locator('.suggestion').count()) > 1)
    await click(dialog.locator('.suggestion button').nth(1), 0.73, 0.5, 440)
  await hold(730)
  await click(by('应用到草稿', dialog), 0.56, 0.5, 530)
  await p.locator('.table-footer').waitFor()
  await hold(1350)
  cue('学年进度', '点学年学分看三期明细。每组单算，多修核心课不抵扣选修。')
  await click(p.locator('.credit-summary'), 0.56, 0.5, 650)
  await dialog.locator('.term-line').first().waitFor()
  await hold(1800)
  await click(by('关闭', dialog), 0.5, 0.5, 420)
  cue('检查学分', '培养方案列出各组课程，以及这学期可供选择的班次。')
  await click(by('培养方案'), 0.5, 0.5, 580)
  await dialog.locator('.group-progress').waitFor()
  await hold(2000)
  await click(by('关闭', dialog), 0.5, 0.5, 380)
  cue('跨期查重', 'B 学期已选的 IS5542 不能重复选。想改期，先移除原来的班次。')
  await click(by('A 学期'), 0.5, 0.5, 520)
  await p.locator('.course-trigger').filter({ hasText: 'IS5542' }).first().waitFor()
  await click(p.locator('.course-trigger').filter({ hasText: 'IS5542' }).first(), 0.9, 0.5, 530)
  await p.locator('.prior-term').first().waitFor()
  await hold(1700)
  await click(by('B 学期'), 0.5, 0.5, 520)
  await p.locator('.block:not(.preview)').first().waitFor()
  await hold(500)
  cue('保存方案', '检查冲突与先修限制，再保存自己的模拟安排。')
  await click(by('保存方案', p.locator('.table-footer')), 0.67, 0.5, 680)
  await hold(1330)
  await click(by('确认保存', dialog), 0.53, 0.5, 440)
  await p.locator('.plan-card').waitFor()
  await hold(780)
  cue('导出课表', '可保存为图片、日历或表格。正式注册仍须到 AIMS 办理。')
  await click(by('导出', p.locator('.plan-card')), 0.5, 0.5, 650)
  await hold(1250)
  await click(by('关闭', dialog), 0.5, 0.5, 380)
  await click(by('模拟选课'), 0.48, 0.5, 500)
  await p.locator('.heading-switch').waitFor()
  cue('切换专业', '再切到数据科学。不同专业的课程与草稿独立保存。')
  await click(p.locator('.heading-switch'), 0.92, 0.48, 550)
  await hold(640)
  await click(dialog.locator('.programme-row').filter({ hasText: 'MSDS1' }), 0.62, 0.48, 650)
  await p.getByRole('heading', { name: '数据科学', exact: true }).waitFor()
  await p.locator('.course-row').first().waitFor()
  await hold(1300)
  await p.locator('.course-trigger').filter({ hasText: 'DSC6001' }).first().scrollIntoViewIfNeeded()
  await click(p.locator('.course-trigger').filter({ hasText: 'DSC6001' }).first(), 0.93, 0.5, 650)
  await hold(1000)
  await click(by('加入 DSC6001 C61'), 0.54, 0.5, 450)
  await hold(1450)
  console.log('演示已录制', cues)
} finally {
  await c.close()
  const path = await v.path()
  await writeFile(
    resolve(out, 'record.json'),
    JSON.stringify({ cues, path, duration: (performance.now() - start) / 1000 }, null, 2),
  )
  await b.close()
  await s.close()
}
