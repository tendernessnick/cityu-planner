import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readJSON, packets, root } from '../scripts/paths'
import {
  sectionMap,
  planChecks,
  makeCandidates,
  creditLabel,
  yearRestriction,
  togglePick,
  pickItems,
} from '../src/domain/planner'
import {
  checkYear,
  crossIssue,
  otherDrafts,
  yearErrors,
  wholeYearIssues,
} from '../src/domain/academicSelection'
import { courseGroup, hasSplitCore } from '../src/domain/courseGroups'
import { annualSummary, goalName } from '../src/domain/annual'
import { isExclusion, catalogueConflict } from '../src/domain/catalogueRules'
import { happens, overlap, getWeeks, weekLabel, calendarNote } from '../src/domain/time'
import { toCalendar } from '../src/domain/export'
import { parseText } from '../src/import/parse'
import {
  defaultProfile as self,
  identity,
  type Programme,
  type ImportPackage,
  type Item,
  type Plan,
  type Meeting,
} from '../src/domain/model'
import { programmePath } from '../src/domain/distribution'
const load = (id: string, term = '202702') =>
  readJSON<ImportPackage>(resolve(packets, programmePath({ id, cohort: 2026 }, term)))
const b = load('MSAIB'),
  a = load('MSAIB', '202609'),
  summer = load('MSAIB', '202706')
const programme = b.programme!
const item = (source: ImportPackage, id: string) => sectionMap(source).get(id)!
const list = (source: ImportPackage, keys: string[]) => ({
  term: source.term,
  items: pickItems(sectionMap(source), keys),
  missing: 0,
})
const plan = (s: ImportPackage, keys: string[]): Plan => ({
  ...list(s, keys),
  id: s.term,
  profile: self,
  crns: keys,
  updated: '',
  name: '复核',
})
const w = item(b, '15096')
const m = (overrides: Partial<Meeting>): Meeting => ({ ...w.section.meetings[0], ...overrides })
const synth = (id: string, meeting: Meeting, ex = ''): Item => ({
  course: { ...w.course, code: id, exclusive: ex },
  section: { ...w.section, meetings: [meeting] },
})
test('授课硕士 65 个项目，195 个包均为 P 或含 P 的共享班；下届无历史课表', () => {
  const dir = JSON.parse(readFileSync(resolve(root, 'public/data/directory.json'), 'utf8'))
  assert.equal(dir.programmes.length, 65)
  assert.equal(dir.upcoming.length, 64)
  assert.ok(
    dir.upcoming.every((p: Programme) => !p.courses.length && p.cohort === 2027 && p.type === 'taught'),
  )
  let packets = 0
  const ids = new Set<string>()
  for (const p of dir.programmes as Programme[]) {
    assert.equal(p.type, 'taught')
    assert.doesNotMatch(p.title, /Master of Philosophy|Doctor of /i)
    for (const t of dir.terms) {
      const x = load(p.id, t)
      packets++
      for (const [id, { section }] of sectionMap(x)) {
        assert.ok(section.level.split(' ').includes('P'))
        ids.add(t + '-' + id)
      }
    }
  }
  assert.equal(packets, 195)
  assert.ok(ids.size > 2000)
})
test('AIB 组别与官网逐课一致，跨期统计按课号去重，排除目录外课程', () => {
  const groups = (tone: string) =>
    programme.courses
      .filter((c) => courseGroup(c).tone === tone)
      .map((c) => c.code)
      .sort()
  assert.deepEqual(groups('ai'), ['IS5113', 'IS5542', 'IS6423'])
  assert.deepEqual(groups('business'), ['AC6761', 'EF5560', 'MGT6310', 'MKT6614', 'MS5215', 'MS6219'])
  assert.equal(groups('elective').length, 13)
  assert.ok(hasSplitCore(programme))
  assert.ok(!hasSplitCore(load('MSDS1').programme!))
  const progress = annualSummary(programme, [
    list(a, ['14029', '15312', '14193', '10657', '10658']),
    list(b, ['15096', '13420', '15881']),
  ]).groups
  assert.deepEqual(
    progress.map((x) => [goalName(x.name), x.amount, x.target]),
    [
      ['AI Core', 9, 9],
      ['Business Core', 3, 9],
      ['选修课', 3, 12],
    ],
  )
  const snapshot = annualSummary(programme, [
    plan(a, ['15312', '10657', '10658']),
    plan(b, ['13420', '15096']),
  ])
  assert.equal(snapshot.credits, 9)
  assert.deepEqual(snapshot.repeated, ['IS5542'])
})
test('六个方向均阻止同课号跨期选班，含时间待定与不同 CRN', () => {
  for (const [earlier, id1] of [
    [a, '10668'],
    [b, '10626'],
    [summer, '10313'],
  ] as const) {
    for (const [later, id2] of [
      [a, '10668'],
      [b, '10626'],
      [summer, '10313'],
    ] as const) {
      if (earlier.term === later.term) continue
      const index = checkYear(later, [list(earlier, [id1])])
      assert.equal(index.issues.get(id2)?.kind, '重复')
      assert.equal(index.issues.get(id2)?.term, earlier.term)
      assert.ok(yearErrors([item(later, id2)], index).length)
    }
  }
  const test = checkYear(b, [list(a, ['15312'])])
  assert.equal(test.issues.get('13420')?.kind, '重复')
  assert.equal(test.issues.get('13512')?.kind, '重复')
  assert.ok(!test.issues.has('15096'))
  assert.deepEqual(togglePick([item(a, '10657')], item(a, '10658')), ['10657', '10658'])
  assert.equal(wholeYearIssues([list(a, ['15312']), list(b, ['13420'])]).length, 1)
})
test('学年草稿仅按相同在读身份读取，已存备选方案、其他学年和方向互不影响', () => {
  const drafts = {
    [identity(self, a.term)]: ['15312'],
    [identity(self, b.term)]: ['13420'],
    [identity(self, '202709')]: ['11002'],
    [identity({ ...self, stream: 'CG' }, summer.term)]: ['10313'],
  }
  assert.deepEqual(otherDrafts({ drafts }, self, b.term), [{ term: a.term, crns: ['15312'] }])
  for (const profile of [
    { ...self, programme: 'MSDS1' },
    { ...self, major: 'A' },
    { ...self, registration: 'B' },
    { ...self, cohort: 2025 },
  ]) {
    assert.equal(otherDrafts({ drafts }, profile, b.term).length, 0)
  }
  assert.equal(otherDrafts({ drafts }, self, '202802').length, 1)
  assert.ok(yearErrors([], checkYear(b, [{ term: a.term, items: [], missing: 1 }])).length)
})
test('跨期不同课程只在实际日期和时间相交时冲突，同 CRN 不误判；明确互斥关系双向检查', () => {
  const prior = [
    { term: a.term, items: [synth('XX5001', m({ from: '2027-01-13', to: '2027-01-13' }))], missing: 0 },
  ]
  assert.equal(crossIssue(w, prior)?.kind, '时间重叠')
  assert.equal(crossIssue(synth('YY5200', m({ from: '2027-01-14' })), prior), undefined)
  assert.equal(crossIssue(synth('YY5200', m({ from: '', to: '' })), prior), undefined)
  assert.equal(crossIssue(synth('YY5200', m({ days: 'T' }), 'XX5001'), prior)?.kind, '互斥')
  assert.equal(crossIssue(synth('YY5200', m({ days: 'T' }), 'XX50011'), prior), undefined)
})
test('官方校历周次、春节停课、特殊短期班、年外日期与 ICS 一致', () => {
  const v = w.section.meetings[0]
  assert.ok(!happens(v, 'W', '2027-02-08'))
  assert.ok(happens(v, 'W', '2027-02-15'))
  assert.match(weekLabel('2027-02-15'), /第 5 周/)
  assert.match(weekLabel('2027-04-12'), /第 13 周/)
  assert.doesNotMatch(weekLabel('2027-02-08'), /第 5 周/)
  assert.doesNotMatch(weekLabel('2027-04-19'), /第 14 周/)
  assert.equal(getWeeks([{ ...w.section, meetings: [m({ from: '2027-02-14' })] }], b.term)[0], '2027-01-11')
  const single = m({ from: '2027-02-10', to: '2027-02-10' })
  assert.ok(happens(single, 'W', '2027-02-08'))
  assert.match(calendarNote(single), /短期班/)
  assert.ok(!overlap(v, single))
  assert.ok(overlap(single, single))
  const ics = toCalendar(plan(b, ['15096', '13421', '13420', '10626']))
  assert.match(ics.content, /EXDATE:20270210T010000Z/)
  assert.match(ics.content, /20270208T110000Z/)
  assert.match(ics.content, /20270329T110000Z/)
  assert.match(ics.content, /20270405T110000Z/)
  assert.equal(ics.omitted, 1)
  assert.equal(ics.count, 3)
  assert.ok(!calendarNote(m({ from: '2028-01-01', to: '2028-03-01' })))
})
test('校方特殊选课条件、异学分班与专业分组保留', () => {
  const ds = load('MSDS1'),
    req = ds.programme!.courses.find((c) => c.code === 'DSC6017')
  assert.match(yearRestriction(req, '202702', 2026), /第二学年/)
  assert.equal(yearRestriction(req, '202802', 2026), '')
  assert.ok(
    planChecks(
      [item(ds, '15270')],
      { ...self, programme: 'MSDS1', registration: 'MSDS1' },
      ds.programme!,
      '202702',
    ).errors.length,
  )
  const restored = parseText(JSON.stringify(ds), ds.term, ds.programme!).programme!
  assert.deepEqual(restored.courses.find((c) => c.code === 'DSC6017')!.remarks, req!.remarks)
  assert.equal(
    creditLabel(load('MSCHEM1').courses.find((c) => c.code === 'CHEM6127')!.sections),
    '3.5/7 学分',
  )
  assert.equal(load('MSSDS1').programme!.courses.filter((c) => c.kind === '选修').length, 10)
  assert.equal(load('LLM3').programme!.courses.filter(isExclusion).length, 21)
  assert.equal(item(load('MBANUGC', '202706'), '10584').section.meetings.length, 1)
  assert.ok(catalogueConflict(load('MARCH2').programme!, ['CA5201', 'CA6164']))
  const pg = load('MSPACG')
  const one = pg.programme!.courses.find((c) => c.code === 'AC6693')
  assert.equal(courseGroup(one, { ...self, stream: 'CG' }).label, 'CG 核心')
  assert.equal(courseGroup(one, { ...self, stream: 'PA' }).tone, 'elective')
  const pa = makeCandidates(
    pg,
    { ...self, programme: 'MSPACG', registration: 'MSPACG', stream: 'PA' },
    pg.programme!,
    true,
  )
  assert.equal(pa.find((c) => c.course.code === 'AC6533')!.sections.length, 0)
})
