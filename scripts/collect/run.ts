/**
 * Explicitly operated, headed Edge reader. The operator logs in on CityU's
 * own page and runs a normal Master Class Schedule search.
 */
import { chromium, type Page } from 'playwright'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { resolve } from 'node:path'
import { existsSync, copyFileSync, mkdirSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'
import { bank, work, readJSON, writeJSON, localPackets, raw } from '../paths'
import { visibleIndex, visibleCourse, visibleDirectory, visibleRequirements } from './visible'
import { buildCatalogue, type GroupSource, type CatalogueSnapshot } from '../catalogues'
import {
  aimURL,
  termYear,
  termTitles,
  yearString,
  type Programme,
  type Schedule,
  type Course,
} from '../../src/domain/model'
import { validTerm, parseAimsTable, type RawDetail, checkSection } from '../../src/domain/section'
import { isolate, programmePath } from '../../src/domain/distribution'
import { hkNow } from '../../src/domain/time'
import { sectionMap } from '../../src/domain/planner'

const arg = (k: string) =>
  process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined
const has = (k: string) => process.argv.includes(k)
const term = arg('--term') || '202702'
if (!validTerm(term) || termYear(term) < 2026) throw Error('请填写当前或未来学期代码，例如 202702')
const year = Number(arg('--year') || termYear(term))
if (year < 2026 || year > termYear(term) || !Number.isInteger(year)) throw Error('入学年无效')
const id = (arg('--programme') || 'MSAIB').toUpperCase().replace(/_M$/, '/M')
if (!/^[A-Z0-9][A-Z0-9_()/\-]{0,27}$/.test(id)) throw Error('专业代码无效')
const all = has('--all'),
  replay = has('--replay'),
  rebuild = has('--catalogue'),
  publishLocal = has('--apply-local')
const yearCode = yearString(year).replace('/', '')
const today = hkNow().slice(0, 10)
const folder = resolve(
  work,
  '缓存/更新暂存',
  today,
  `${year}-${term}-${all ? 'all' : id.replace('/', '_')}`,
)
const courseBank = resolve(bank, 'schedule-' + term + '.json')
const programmeBank = resolve(bank, 'programmes-' + year + '.json')
const previous = existsSync(courseBank) ? readJSON<Schedule>(courseBank) : undefined
const approved = (s: string, host: string) => {
  const u = new URL(s)
  return u.origin === 'https://' + host && !u.username && !u.password
}
export function validateBank(s: Schedule) {
  if (!validTerm(s.term) || !s.courses.length) throw Error('缺少有效课程')
  const rows = s.courses.flatMap((c) => c.sections)
  if (!rows.length || rows.length !== sectionMap(s).size) throw Error('发现空课表或重复 CRN')
  for (const v of rows) checkSection(v)
}
function install(file: string, data: unknown) {
  if (existsSync(file)) {
    const path = resolve(folder, '备份', String(Date.now()) + '-' + file.split(/[\\/]/).at(-1))
    mkdirSync(resolve(folder, '备份'), { recursive: true })
    copyFileSync(file, path)
  }
  writeJSON(file, data)
}
async function main() {
  const ui = createInterface({ input: stdin, output: stdout })
  const browser = replay
    ? undefined
    : await chromium.launch({
        headless: false,
        channel: process.env.CITYU_BROWSER === 'chrome' ? 'chrome' : 'msedge',
      })
  const context = await browser?.newContext({ viewport: null, acceptDownloads: false })
  const prompt = async (q: string) => {
    const a = await ui.question(q + '　按回车继续，输入 q 退出。')
    if (a.trim().toLowerCase() === 'q') throw Error('用户结束本次整理，已有分发数据未变')
  }
  try {
    const programmes = existsSync(programmeBank)
      ? readJSON<Programme[]>(programmeBank).filter((p) => p.type === 'taught')
      : []
    if (has('--admissions')) {
      const intake = year + 1
      let rows: string[][] = []
      if (replay) {
        const cached = resolve(bank, 'admissions-' + intake + '.json')
        if (existsSync(cached)) rows = readJSON<string[][]>(cached)
        else {
          const source = readJSON<{ ac27?: string[][]; admissions?: string[][] }>(
            resolve(raw, 'summary-' + yearCode + '.json'),
          )
          rows = source.admissions ?? source.ac27 ?? []
        }
      } else {
        const page = await context!.newPage()
        await page.goto('https://www.cityu.edu.hk/pg/taught-postgraduate-programmes/list', {
          waitUntil: 'domcontentloaded',
        })
        await prompt('请确认招生列表为 ' + yearString(intake) + ' 并已显示各院系完整清单。')
        if (
          !approved(page.url(), 'www.cityu.edu.hk') ||
          !(await page.locator('body').innerText()).includes(yearString(intake))
        )
          throw Error('招生页年份与目标不一致')
        rows = await page.evaluate(() =>
          [...document.querySelectorAll('tr')]
            .filter((r) => r.cells.length >= 3 && /^P\d+$/i.test(r.cells[0].innerText.trim()))
            .map((r) => [
              r.cells[0].innerText.trim().toUpperCase(),
              r.cells[1].innerText.trim(),
              r.cells[1].querySelector('a')?.href || '',
              r.cells[2].innerText.trim(),
            ]),
        )
      }
      rows = rows.filter(
        (r) =>
          r[2] &&
          approvedSafe(r[2], 'www.cityu.edu.hk') &&
          r[2].includes('/' + intake + '/') &&
          /^P\d+$/i.test(r[0]),
      )
      if (!rows.length) throw Error('没有找到下一学年招生项目')
      const dest = resolve(folder, 'admissions-' + intake + '.json')
      writeJSON(dest, rows)
      if (publishLocal) install(resolve(bank, 'admissions-' + intake + '.json'), rows)
      console.log(
        '已核对招生列表 ' +
          yearString(intake) +
          '。原始列表 ' +
          rows.length +
          ' 行，打包时按正式学位和招生编号去重。文件 ' +
          dest,
      )
      return
    }
    if (rebuild) {
      if (!all) throw Error('刷新全校目录时请使用 --all --catalogue；只研究单个专业可使用 --programme。')
      const next: Programme[] = []
      {
        const type = 'taught' as const
        const code = 'TP'
        let source: CatalogueSnapshot
        if (replay) {
          source = readJSON<CatalogueSnapshot>(resolve(raw, 'catalogue-' + yearCode + '.json'))
          const supplement = resolve(raw, 'catalogue-groups-' + yearCode + '.json')
          if (existsSync(supplement)) {
            for (const [id, groups] of Object.entries(readJSON<Record<string, GroupSource[]>>(supplement)))
              if (source.pgDetails[id]) source.pgDetails[id].groups = groups
          }
        } else {
          const page = await context!.newPage()
          await page.goto(
            'https://www.cityu.edu.hk/pg/current/catalogue/catalogue_' +
              code +
              '.htm?page=' +
              code +
              '/' +
              code +
              '_programme_index.htm',
            { waitUntil: 'domcontentloaded' },
          )
          await prompt(
            '请确认 Edge 中为学校 ' +
              yearString(year) +
              ' 学年' +
              '授课型硕士' +
              '项目目录，若有校方验证请自行完成。',
          )
          if (
            !approved(page.url(), 'www.cityu.edu.hk') ||
            !(await page.locator('body').innerText()).includes(yearString(year))
          )
            throw Error('目录年份或地址不符')
          const programmes = (await visibleDirectory(page)).filter((x) =>
            /Master of|Executive Master|碩士/.test(x.title),
          )
          if (!programmes.length) throw Error('未显示硕士专业，请检查页面')
          source = { programmes, pgDetails: {} }
          const details = await context!.newPage()
          for (const p of programmes) {
            if (!approved(p.href, 'www.cityu.edu.hk') || !p.href.includes('/' + yearCode + '/programme/'))
              throw Error('专业链接不属于当前学校目录')
            const file = p.href
              .split('/')
              .at(-1)!
              .replace(/\.htm$/, '')
            await details.goto(p.href, { waitUntil: 'domcontentloaded' })
            await details
              .getByText(/Programme Requirements/i)
              .first()
              .waitFor({ timeout: 15000 })
            source.pgDetails[file] = await visibleRequirements(details)
            await pause(700)
          }
          await details.close()
          await page.close()
          writeJSON(resolve(folder, 'catalogue-' + type + '.json'), source)
        }
        next.push(...buildCatalogue(source, year, type))
      }
      if (
        !next.length ||
        next.some((p) => !p.courses.length) ||
        new Set(next.map((p) => p.id)).size !== next.length
      )
        throw Error('目录重复或缺课，未替换现用文件')
      writeJSON(resolve(folder, 'programmes-' + year + '.json'), next)
      if (publishLocal) install(programmeBank, next)
      console.log('已核对 ' + next.length + ' 个硕士项目。输出位置 ' + folder)
      return
    }
    const p = programmes.find((x) => x.id === id)
    if (!all && !p) throw Error('本学年没有该在读代码，请核对目录。首次更新请先执行 --catalogue --all')
    if (!all && p && !replay && !has('--use-catalogue-cache')) {
      if (!approved(p.url, 'www.cityu.edu.hk') || !p.url.includes('/' + yearCode + '/programme/'))
        throw Error('培养方案链接或年份无效')
      const pg = await context!.newPage()
      await pg.goto(p.url, { waitUntil: 'domcontentloaded' })
      await prompt('请在 Edge 核对 ' + p.title + ' 培养方案页。')
      const entry = await visibleRequirements(pg)
      const snap = {
        programmes: [{ school: p.school, title: p.title + '\n' + p.chinese, unit: p.unit, href: p.url }],
        pgDetails: { [p.id.replace('/', '_')]: entry },
      }
      const current = buildCatalogue(snap, year, p.type)[0]
      if (!current?.courses.length) throw Error('没有识别到培养方案课程，请确认页面已加载')
      p.courses = current.courses
      p.credits = current.credits
      p.catalogue = current.catalogue
      await pg.close()
    }
    const targeted = new Set(p?.courses.map((x) => x.code) ?? [])
    if (!all && previous && p) for (const c of isolate(p, previous).courses) targeted.add(c.code)
    const schedule: Schedule = { schema: 'cityu.schedule/v1', term, courses: [] }
    if (replay) {
      if (!previous || previous.term !== term) throw Error('缺少可回放的当前学期快照')
      schedule.courses = previous.courses.filter((c) => all || targeted.has(c.code))
    } else {
      const seen = new Map<string, Course>()
      const sources = ['P']
      const login = await context!.newPage()
      await login.goto(aimURL, { waitUntil: 'domcontentloaded' })
      for (const level of sources) {
        const title = termTitles(term),
          levelName = 'Postgraduate Degree'
        let index: Awaited<ReturnType<typeof visibleIndex>> | undefined, tab: Page | undefined
        while (!index) {
          await prompt(
            '请自己登录学校服务站，在 AIMS 搜索 Master Class Schedule，选择 ' +
              title +
              '，Level 选 ' +
              levelName +
              '，保留全部科目并点 Search Class。停留在 Courses Offered 结果总表。',
          )
          for (const page of context!.pages().reverse()) {
            if (
              !approvedSafe(page.url(), 'banweb.cityu.edu.hk') ||
              !page.url().includes('hwscrssh_cityu.P_GetCrse')
            )
              continue
            const data = await visibleIndex(page)
            if (!data.heading.includes(title) || !data.asOf || !data.rows.length) continue
            if (!data.rows.some((r) => r.cells[6].includes(level))) continue
            index = data
            tab = page
            break
          }
          if (!index) console.log('没有读到指定学期的结果总表。请检查学校页面和学期。')
        }
        const entries = index.rows.filter((x) => all || targeted.has(x.cells[1] + x.cells[2]))
        console.log(levelName + ' 总表匹配 ' + entries.length + ' 门，将逐门读取公开显示的班次。')
        for (const [idx, { cells, detail }] of entries.entries()) {
          const code = cells[1] + cells[2]
          if (seen.has(code)) continue
          if (!/^[A-Z]+\d{3,5}[A-Z0-9]*$/.test(code)) throw Error('课号格式变化，请先复核 ' + code)
          const u = new URL(detail, tab!.url())
          if (
            !approved(u.href, 'banweb.cityu.edu.hk') ||
            !u.pathname.endsWith('hwscrssh_cityu.P_DispOneSection') ||
            u.searchParams.get('term') !== term ||
            u.searchParams.get('subj') + String(u.searchParams.get('crse')) !== code
          )
            throw Error('学校详情链接格式变化，已暂停 ' + code)
          const path = resolve(folder, '班次', code + '.json')
          let rawItem: RawDetail
          if (has('--resume') && existsSync(path)) rawItem = readJSON<RawDetail>(path)
          else {
            const link = tab!
              .getByRole('row')
              .filter({ has: tab!.getByRole('link', { name: cells[1], exact: true }) })
              .filter({ has: tab!.getByRole('link', { name: cells[2], exact: true }) })
              .getByRole('link', { name: cells[2], exact: true })
            if ((await link.getAttribute('href', { timeout: 6000 })) !== detail)
              throw Error('课程链接已变更，请重新搜索。')
            await link.press('Enter', { timeout: 10000 })
            await tab!
              .getByRole('link', { name: 'Click here for course catalogue', exact: true })
              .waitFor({ timeout: 18000 })
            const result = await visibleCourse(tab!)
            if (
              result.course !== code ||
              !result.heading.includes(title) ||
              !result.asOf ||
              !result.rows.length
            )
              throw Error('学校页面或会话发生变化，未继续处理 ' + code)
            rawItem = result
            writeJSON(path, rawItem)
            await tab!.goBack({ waitUntil: 'domcontentloaded' })
            await tab!
              .getByRole('heading', { name: 'Courses Offered in ' + title, exact: true })
              .waitFor({ timeout: 18000 })
            await pause(1000)
          }
          if (rawItem.course !== code) throw Error('缓存课号不匹配')
          seen.set(code, parseAimsTable(rawItem, cells[0]))
          console.log(idx + 1 + '/' + entries.length + '  ' + code)
        }
        if (all) await tab!.close()
      }
      schedule.courses = [...seen.values()]
    }
    schedule.courses = schedule.courses
      .map((c) => ({ ...c, sections: c.sections.filter((s) => s.level.split(/\s+/).includes('P')) }))
      .filter((c) => c.sections.length)
    if (!schedule.courses.length) throw Error('当前未匹配班次，不覆盖已有文件。')
    validateBank(schedule)
    if (all) {
      if (previous && previous.courses.length > schedule.courses.length * 1.15)
        throw Error('课程数显著下降，请检查是否只查询了部分学系。未覆盖已有文件。')
      const dest = resolve(folder, 'schedule-' + term + '.json')
      writeJSON(dest, schedule)
      if (publishLocal) install(courseBank, schedule)
      console.log(
        '全校快照 ' +
          dest +
          '，共 ' +
          schedule.courses.length +
          ' 门，' +
          sectionMap(schedule).size +
          ' 班。' +
          (publishLocal ? '本机班次库已更新，请继续生成并核验分专业文件。' : '现用数据未改变。'),
      )
    } else {
      const result = isolate(p!, schedule)
      if (!sectionMap(result).size) throw Error('没有符合所选专业和届别的班次，未更新。')
      const code = p!.id.replace('/', '_')
      const out = resolve(work, '专业导入包', code + '-' + year, code + '-' + term + '.json')
      writeJSON(out, result)
      if (publishLocal) {
        const refreshed = new Map(schedule.courses.map((c) => [c.code, c]))
        const full = previous
          ? {
              ...previous,
              courses: [
                ...previous.courses.filter((c) => !refreshed.has(c.code)),
                ...refreshed.values(),
              ].sort((a, b) => a.code.localeCompare(b.code)),
            }
          : schedule
        validateBank(full)
        install(courseBank, full)
        install(programmeBank, programmes)
        install(resolve(localPackets, programmePath(p!, term)), result)
      }
      console.log(
        '专业 ' +
          code +
          '，目录 ' +
          p!.courses.length +
          ' 门，当前学期匹配 ' +
          result.courses.filter((c) => c.sections.length).length +
          ' 门、' +
          sectionMap(result).size +
          ' 个班次。输出 ' +
          out,
      )
      console.log(
        '快照中缺少开课信息的培养方案课程',
        p!.courses
          .filter((x) => !schedule.courses.some((c) => c.code === x.code))
          .map((c) => c.code)
          .join(', ') || '无',
      )
    }
  } finally {
    ui.close()
    await context?.close()
    await browser?.close()
  }
}
function approvedSafe(url: string, host: string) {
  try {
    return approved(url, host)
  } catch {
    return false
  }
}
main().catch((e) => {
  console.error('更新停止。' + String(e.message).split('\n')[0])
  process.exitCode = 1
})
