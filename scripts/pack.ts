/** 离线按专业生成分发文件。班次源、课程资料与前端输出互相独立。 */
import { resolve } from 'node:path'
import { existsSync, readdirSync } from 'node:fs'
import { bank, localPackets, raw, readJSON, root, writeJSON } from './paths'
import { buildCatalogue, type GroupSource, type CatalogueSnapshot } from './catalogues'
import { isolate, programmePath } from '../src/domain/distribution'
import { clash, isScheduled } from '../src/domain/time'
import { termCodes, yearString, type Programme, type Schedule, type Section } from '../src/domain/model'
import { parseAimsTable, type RawDetail } from '../src/domain/section'
import * as OpenCC from 'opencc-js'
const arg = (s: string) =>
  process.argv.includes(s) ? process.argv[process.argv.indexOf(s) + 1] : undefined
const year = Number(arg('--year') || 2026),
  academic = yearString(year).replace('/', '')
if (!Number.isInteger(year) || year < 2026 || year > 2100) throw Error('仅处理 2026/27 及以后学年')
const filter = arg('--programme')?.toUpperCase()
const outputDir = arg('--output') ? resolve(arg('--output')!) : localPackets
const catalogueFile = resolve(bank, `programmes-${year}.json`)
const named = (name: string) => resolve(raw, name + '.json')
const refresh = process.argv.includes('--from-snapshots')
if (refresh) {
  const catalogue = readJSON<CatalogueSnapshot>(named('catalogue-' + academic))
  const groupFile = named('catalogue-groups-' + academic)
  if (existsSync(groupFile)) {
    const groups = readJSON<Record<string, GroupSource[]>>(groupFile)
    for (const [id, gs] of Object.entries(groups))
      if (catalogue.pgDetails[id]) catalogue.pgDetails[id].groups = gs
  }
  const ps = buildCatalogue(catalogue, year, 'taught')
  if (!ps.length || ps.some((p) => !p.courses.length && !p.note)) throw Error('培养方案缺失')
  const src = year === 2026 ? raw : resolve(raw, academic)
  const parts: Record<string, Record<string, RawDetail>> = { A: {}, B: {}, S: {} }
  for (const file of readdirSync(src).filter((f) => /^sections-.*\.json$/.test(f))) {
    const obj = readJSON<Record<string, Record<string, RawDetail>>>(resolve(src, file))
    for (const [key, details] of Object.entries(obj))
      for (const [code, detail] of Object.entries(details)) {
        if (!parts[key] || detail.course !== code) throw Error('学期或课程号不一致 ' + code)
        const before = parts[key][code]
        if (before && JSON.stringify(before) !== JSON.stringify(detail))
          throw Error('同一门课程有多个快照，请先选择一个版本 ' + code)
        parts[key][code] = detail
      }
  }
  type Summary = Record<string, { courses: string[][] }>
  const a = readJSON<Summary>(resolve(src, 'summary-' + academic + '.json'))
  const staged: Schedule[] = []
  for (const [i, term] of termCodes(year).entries()) {
    const k = 'ABS'[i]
    // The PG summary may show R even when the detail includes a shared P section.
    // Never use the summary level to discard such a section.
    const source = a[k].courses.filter(
      (row) => row[6].split(/\s+/).includes('P') || parts[k][row[1] + row[2]],
    )
    const entries = new Map(source.map((row) => [row[1] + row[2], row]))
    if (!entries.size || entries.size !== source.length) throw Error('授课式目录为空或课号重复 ' + k)
    const seen = new Set<string>()
    const courses = [...entries]
      .map(([code, row]) => {
        const entry = parts[k][code]
        if (!entry) throw Error('缺少明细 ' + code)
        const c = parseAimsTable(entry, row[0])
        c.sections = c.sections.filter((s) => s.level.split(/\s+/).includes('P'))
        for (const s of c.sections) {
          if (seen.has(s.crn)) throw Error('CRN 重复 ' + s.crn)
          seen.add(s.crn)
        }
        return c
      })
      .filter((c) => c.sections.length > 0)
      .sort((a, b) => a.code.localeCompare(b.code))
    staged.push({ schema: 'cityu.schedule/v1', term, courses })
  }
  writeJSON(catalogueFile, ps)
  for (const schedule of staged) writeJSON(resolve(bank, 'schedule-' + schedule.term + '.json'), schedule)
}
const ps = readJSON<Programme[]>(catalogueFile).filter((p) => p.type === 'taught')
const selected = ps.filter((p) => !filter || p.id === filter || p.id.replace('/', '_') === filter)
if (!selected.length) throw Error('没有这一专业，请使用在读专业代码')
const toCN = OpenCC.Converter({ from: 'hk', to: 'cn' })
const admissionsFile = named('summary-' + academic)
const admissionSource = existsSync(admissionsFile)
  ? readJSON<{ ac27?: string[][]; admissions?: string[][] }>(admissionsFile)
  : {}
const intakePath = resolve(bank, 'admissions-' + (year + 1) + '.json')
const admit = existsSync(intakePath)
  ? readJSON<string[][]>(intakePath)
  : (admissionSource.admissions ?? admissionSource.ac27 ?? [])
const future: Programme[] = []
const school = (x: string) => x.replaceAll('-', ' ')
const normal = (s: string) =>
  toCN(s.normalize('NFKC'))
    .replace(/[\s()*]/g, '')
    .toLowerCase()
const officialFile = named('catalogue-' + academic)
const schools = existsSync(officialFile) ? readJSON<CatalogueSnapshot>(officialFile).programmes : []
const schoolMap = Object.fromEntries(
  schools.map((a) => [
    a.school
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim(),
    ps.find((p) => p.url === a.href)?.school,
  ]),
)
for (const [id, bilingual, url] of admit) {
  const [title, zh = ''] = bilingual.split('\n')
  if (
    !/^P\d+$/i.test(id) ||
    !url.includes('/' + (year + 1) + '/') ||
    !url.startsWith('https://www.cityu.edu.hk/') ||
    !/\b(?:MA|MSc|EMBA|MSocSc|MFA|Master)\b/.test(title) ||
    future.some((f) => f.id === id)
  )
    continue
  const chinese = zh.normalize('NFKC')
  const fragments = new URL(url).pathname
    .split('/' + (year + 1) + '/')
    .at(-1)!
    .split('/')
  const name = toCN(chinese)
    .replace(/\s*\*.*$/, '')
    .replace(/^(?:理学|文学|社会科学|法学|艺术)?硕士\s*\(([^)]+)\).*$/, '$1')
    .replace(/硕士$/, '')
  future.push({
    id,
    name: name || title,
    chinese,
    title,
    cohort: year + 1,
    type: 'taught',
    url,
    school: schoolMap[school(fragments[0])] || school(fragments[0]),
    unit: school(fragments[1] || ''),
    courses: [],
    credits: '',
    catalogue: '',
    note: '招生项目，待公布当届培养方案及开课安排。',
  })
}
for (const p of ps) {
  const matches = future.filter((f) => normal(f.chinese) === normal(p.chinese))
  if (matches.length === 1) p.aliases = Array.from(new Set([...(p.aliases || []), matches[0].id]))
}
const terms = termCodes(year).filter((t) => existsSync(resolve(bank, 'schedule-' + t + '.json')))
if (!terms.length) throw Error('没有本学年可用的班次快照，未替换在读目录')
const demoId = ps.find((p) => p.id === 'MSAIB')?.id ?? ps[0].id
let updated = ''
const count: Record<string, number[]> = {}
for (const term of termCodes(year)) {
  const file = resolve(bank, 'schedule-' + term + '.json')
  if (!existsSync(file)) {
    console.warn('未获得该学期开课信息', term)
    continue
  }
  const schedule = readJSON<Schedule>(file)
  if (schedule.term !== term) throw Error('快照学期不符')
  const latest = schedule.courses
    .flatMap((c) => c.sections.map((s) => s.asOf.slice(0, 10)))
    .sort()
    .at(-1)
  if (latest && latest > updated) updated = latest
  const preview = ['202609', '202702', '202706'].indexOf(term)
  const ids = [
    ['14049', '14029', '14015', '10662', '12233'],
    ['15097', '15100', '10623', '14024', '13420'],
    ['10280', '10361'],
  ][preview]
  for (const p of selected) {
    const payload = isolate(p, schedule)
    writeJSON(resolve(outputDir, programmePath(p, term)), payload)
    const codes = new Set(p.courses.map((r) => r.code))
    const inPool = payload.courses.filter((c) => codes.has(c.code) && c.sections.length)
    count[p.id] ??= []
    count[p.id].push(
      inPool.length,
      inPool.flatMap((c) => c.sections).length,
      payload.courses.filter((c) => !codes.has(c.code)).length,
    )
    if (!filter && p.id === demoId) {
      const demoSections: Section[] = []
      for (const c of payload.courses) {
        if (demoSections.length >= 5) break
        if (!codes.has(c.code)) continue
        const pick = c.sections.find(
          (s) =>
            Number(s.credits) > 0 &&
            s.meetings.every(isScheduled) &&
            !demoSections.some((old) => clash(old, s)) &&
            (ids ? ids.includes(s.crn) : s.web === 'Y' && Number(s.available) > 0),
        )
        if (pick) demoSections.push(pick)
      }
      const courses = payload.courses.flatMap((c) => {
        const sections = c.sections.filter((s) => demoSections.includes(s))
        return sections.length ? [{ ...c, sections }] : []
      })
      writeJSON(resolve(root, `public/data/preview-${term}.json`), {
        schema: schedule.schema,
        term,
        // Include only the small demonstration curriculum, never another programme or class list.
        programme: {
          ...p,
          courses: p.courses.map(({ code, title, credits, groups, kind }) => ({
            code,
            title,
            credits,
            groups,
            kind,
          })),
        },
        courses,
      })
    }
  }
}
if (!filter)
  writeJSON(resolve(root, 'public/data/directory.json'), {
    year,
    demoId,
    programmes: ps.map((p) => ({ ...p, courses: [] })),
    upcoming: future,
    terms,
    updated,
  })
console.log('独立课表目录', outputDir, '本期项目数', selected.length, '招生预告', future.length)
console.log(
  '每学期依次为培养方案开课数、适用班次、额外开放课程数',
  filter ? count : Object.fromEntries(['MSAIB', 'MSDS1', 'MSF', 'MSCS3'].map((k) => [k, count[k]])),
)
