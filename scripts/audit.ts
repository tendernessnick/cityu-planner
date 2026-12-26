/** Structural audit of a release, plus a human-readable pilot reconciliation. */
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { deepStrictEqual, ok, equal } from 'node:assert/strict'
import type { Directory } from '../src/domain/storage'
import type { Programme, Schedule, ImportPackage } from '../src/domain/model'
import { termFull } from '../src/domain/model'
import { isolate, programmePath, matchesPositive } from '../src/domain/distribution'
import { checkSection, cleanMeeting } from '../src/domain/section'
import { sectionMap, assess } from '../src/domain/planner'
import { toCSV } from '../src/domain/export'
import { work, bank, root, readJSON, packets, writeJSON } from './paths'
const directory = readJSON<Directory>(resolve(root, 'public/data/directory.json'))
const year = directory.year
const all = readJSON<Programme[]>(resolve(bank, 'programmes-' + year + '.json'))
const reportDir = resolve(work, '验收')
const pilotId = (directory.demoId || 'MSAIB').replace('/', '_')
const pilot = resolve(work, '专业导入包/' + pilotId + '-' + year)
mkdirSync(reportDir, { recursive: true })
mkdirSync(pilot, { recursive: true })
ok(directory.programmes.every((p) => p.cohort === year && p.type === 'taught' && !p.courses.length))
ok(directory.upcoming.every((p) => p.cohort > year && !p.courses.length && p.note))
equal(new Set(directory.programmes.map((p) => p.id)).size, all.length)
equal(new Set(directory.upcoming.map((p) => p.id)).size, directory.upcoming.length)
ok(
  readdirSync(resolve(root, 'public/data')).every((k) =>
    /^directory\.json$|^preview-20\d{4}\.json$/.test(k),
  ),
  '前端发现不应打包的数据',
)
const rows: unknown[][] = [
  [
    '入学年',
    '专业代码',
    '中文名称',
    '学位类型',
    '院系',
    '培养方案课程数',
    '学期',
    '目录内开课',
    '目录内匹配班次',
    '目录外明确开放课程',
    '总匹配班次',
    '快照最早',
    '快照最晚',
    '官方培养方案',
  ],
]
const aib = all.find((p) => p.id === (directory.demoId ?? 'MSAIB')) ?? all[0]
const summary: Record<string, object> = {}
const pilotResults: Record<string, ImportPackage> = {}
let files = 0,
  unassigned = 0,
  matched = 0,
  sourceCount = 0,
  emptyMeetings = 0
const uniqueCourses = new Set<string>()
for (const t of directory.terms) {
  const snapshot = readJSON<Schedule>(resolve(bank, 'schedule-' + t + '.json'))
  const index = sectionMap(snapshot),
    scope = new Set<string>(),
    active = new Set<string>(),
    covered = new Set<string>()
  equal(t, snapshot.term)
  equal(index.size, snapshot.courses.flatMap((c) => c.sections).length)
  equal(new Set(snapshot.courses.map((c) => c.code)).size, snapshot.courses.length)
  for (const [id, item] of index) {
    uniqueCourses.add(item.course.code)
    checkSection(item.section)
    equal(item.section.crn, id)
    ok(item.section.meetings.length >= 1)
    ok(item.section.asOf && /^20\d\d-\d\d-\d\d \d\d:\d\d$/.test(item.section.asOf))
    for (const m of item.section.meetings) {
      deepStrictEqual(cleanMeeting(m), m)
      if (!m.start || !m.days) emptyMeetings++
    }
  }
  for (const p of all) {
    const file = resolve(packets, programmePath(p, t))
    const r = readJSON<ImportPackage>(file),
      entries = sectionMap(r)
    equal(r.programme?.id, p.id)
    equal(r.term, t)
    equal(r.programme?.cohort, p.cohort)
    ok(r.programme!.url.startsWith('https://www.cityu.edu.hk/catalogue/pg/'))
    ok(r.programme!.courses.length > 0 || r.programme!.note)
    deepStrictEqual(r.courses, isolate(p, snapshot).courses)
    const pool = new Set(p.courses.map((x) => x.code))
    const outside = new Set<string>(),
      inside = new Set<string>()
    let n = 0
    const instants: string[] = []
    for (const [id, item] of entries) {
      const { section: s, course: c } = item
      equal(index.get(id)?.course.code, c.code)
      deepStrictEqual(s, index.get(id)?.section)
      ok(s.level.split(/\s+/).includes('P'), '班次未向授课型硕士开放')
      const registrations = p.id === 'MSBISA' ? ['MSBISA', 'MSBISB'] : [p.id]
      const valid = registrations.some(
        (registration) =>
          assess(s, { programme: p.id, registration, cohort: year, major: '', stream: '' }, p).blocked
            .length === 0,
      )
      ok(valid, '发现不适用班次 ' + p.id + ' ' + t + ' ' + id)
      if (pool.has(c.code)) {
        inside.add(c.code)
        n++
      } else {
        ok(
          registrations.some((a) => matchesPositive(s, a)),
          '目录外班次没有专业授权 ' + c.code,
        )
        outside.add(c.code)
      }
      scope.add(id)
      active.add(p.id)
      instants.push(s.asOf)
      covered.add(c.code)
    }
    instants.sort()
    rows.push([
      year,
      p.id,
      p.name,
      '授课型硕士',
      p.unit,
      p.courses.length,
      t,
      inside.size,
      n,
      [...outside].join(' '),
      entries.size,
      instants[0],
      instants.at(-1),
      p.url,
    ])
    if (p.id === aib.id) {
      pilotResults[t] = r
      writeFileSync(resolve(pilot, pilotId + '-' + t + '.json'), readFileSync(file))
    }
    files++
  }
  const pre = resolve(root, 'public/data/preview-' + t + '.json')
  if (existsSync(pre)) {
    const example = readJSON<Schedule>(pre)
    const valid = sectionMap(pilotResults[t])
    for (const [crn, v] of sectionMap(example)) deepStrictEqual(v.section, valid.get(crn)?.section)
  }
  sourceCount += index.size
  matched += scope.size
  unassigned += index.size - scope.size
  summary[t] = {
    sourceCourses: snapshot.courses.length,
    sourceSections: index.size,
    matchedCourses: covered.size,
    matchedSections: scope.size,
    programmesWithClasses: active.size,
  }
}
const pilotCodes = aib.courses.map((x) => x.code)
const extras = [
  ...new Set(
    Object.values(pilotResults)
      .flatMap((s) => s.courses.map((c) => c.code))
      .filter((c) => !pilotCodes.includes(c)),
  ),
]
const reconcile: unknown[][] = [
  [
    '课程代码',
    '英文名称',
    '培养方案分组',
    '目录学分',
    ...directory.terms.map((t) => termFull(t) + ' 班次及 CRN'),
    '跨学期是否匹配',
    '校方课程目录',
  ],
]
for (const code of [...pilotCodes, ...extras]) {
  const entry = aib.courses.find((c) => c.code === code)
  const matches = Object.values(pilotResults).map((s) => s.courses.find((c) => c.code === code))
  reconcile.push([
    code,
    entry?.title || matches.find(Boolean)?.title,
    entry?.groups.join(' / ') || 'AIMS 另开放，学位学分待核对',
    entry?.credits,
    ...matches.map((c) =>
      c
        ? c.sections.map((s) => s.label + ' (' + s.crn + ')').join(' / ') || '有开课，专业未匹配'
        : '未匹配开课',
    ),
    matches.some((c) => c?.sections.length) ? '是' : '否',
    aib.url.replace('programme/' + pilotId + '.htm', 'course/' + code + '.htm'),
  ])
}
if (year === 2026) {
  equal(pilotCodes.length, 22)
  equal(reconcile.slice(1, 23).filter((r) => r.at(-2) === '是').length, 22)
  equal(all.filter((p) => p.type === 'taught').length, 65)
  equal(all.length, 65)
  equal(directory.programmes.length, 65)
  equal(files, 65 * directory.terms.length)
}
const coveredRows = rows.length - 1
equal(coveredRows, all.length * directory.terms.length)
const report = {
  year,
  directory: all.length,
  admissionsOnly: directory.upcoming.length,
  files,
  uniqueCourses: uniqueCourses.size,
  sourceCount,
  matched,
  unassigned,
  emptyMeetings,
  summary,
  pilotCourses: pilotCodes.length,
  pilotExtras: extras,
}
writeFileSync(resolve(reportDir, '按专业与学期覆盖核查.csv'), toCSV(rows))
writeFileSync(resolve(pilot, pilotId + '-逐门核对.csv'), toCSV(reconcile))
writeJSON(resolve(reportDir, '数据核验结果.json'), report)
console.log(JSON.stringify(report, null, 2))
