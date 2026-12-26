import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { readJSON } from '../scripts/paths'
import {
  defaultProfile as p,
  dayKeys,
  identity,
  type Programme,
  type ImportPackage,
  type Meeting,
  type Section,
  type Item,
} from '../src/domain/model'
import { parseText, sampleCSV } from '../src/import/parse'
import {
  parseDay,
  parseAsOf,
  overlap,
  happens,
  firstOnOrAfter,
  normalizeDate,
  normalizeClock,
  dayISO,
  dateStamp,
  DAY,
} from '../src/domain/time'
import {
  assess,
  makeCandidates,
  mergeSchedule,
  sectionMap,
  totals,
  replacement,
  planChecks,
  togglePick,
} from '../src/domain/planner'
import { arrange } from '../src/domain/layout'
import { rowsForPlan, toCSV, toCalendar } from '../src/domain/export'
const schedule = readJSON<ImportPackage>(resolve('tests/fixtures/pilot-b.json'))
const prog = schedule.programme!
const map = sectionMap(schedule)
const w = map.get('15096')!,
  alt = map.get('15097')!,
  extra = map.get('15881')!,
  full = map.get('13512')!
const meet = (data: Partial<Meeting> = {}): Meeting => ({ ...w.section.meetings[0], ...data })
const sec = (data: Partial<Section> = {}) => ({ ...w.section, ...data })
const item = (data: Partial<Section>): Item => ({ course: w.course, section: sec(data) })
const plan = {
  id: 'test',
  profile: p,
  name: '中英文测试',
  term: '202702',
  crns: ['15096'],
  updated: '2026-12-26 15:18',
  items: [w],
}
test('MSAIB 22 门课程分类与额外开放课分开', () => {
  assert.equal(prog.courses.length, 22)
  assert.equal(prog.courses.filter((c) => c.kind === '核心').length, 9)
  assert.equal(prog.courses.filter((c) => c.kind === '选修').length, 13)
  assert.equal(makeCandidates(schedule, p, prog).length, 13)
  assert.equal(makeCandidates(schedule, p, prog).find((c) => c.course.code === 'IS6924')?.kind, '其他')
  assert.equal(map.size, 24)
  assert.equal(map.get('15098'), undefined)
  assert.equal(map.get('15099'), undefined)
  assert.equal(full.section.available, 0)
  assert.ok(planChecks([full, extra], p, prog).notes.some((x) => x.includes('已满')))
  assert.ok(planChecks([full, extra], p, prog).notes.some((x) => x.includes('未列入')))
})
test('入学专业、年级、否定、分流和学位限制精确匹配', () => {
  assert.equal(assess(sec({ notes: ['only for Programme: MSAIB1, MSAIBB'] }), p, prog).blocked.length, 1)
  assert.equal(assess(sec({ notes: ['not for Programme: MSAIB'] }), p, prog).blocked.length, 1)
  assert.equal(assess(sec({ notes: ['only for Cohort: 2025, 2026'] }), p, prog).blocked.length, 0)
  assert.equal(assess(sec({ notes: ['not for Cohort: 2026'] }), p, prog).blocked.length, 1)
  assert.equal(assess(sec({ notes: ['only for Stream: TI'] }), p, prog).checks.length, 1)
  assert.equal(
    assess(sec({ notes: ['only for Stream: TI'] }), { ...p, stream: 'ZZ' }, prog).blocked.length,
    1,
  )
  assert.equal(
    assess(sec({ notes: ['only for Major: PA'] }), { ...p, major: 'PA' }, prog).blocked.length,
    0,
  )
  assert.equal(assess(sec({ level: 'R' }), p, prog).blocked.length, 1)
  assert.notEqual(identity(p, '202702'), identity(p, '202609'))
  assert.notEqual(identity(p, '202702'), identity({ ...p, stream: 'IAM' }, '202702'))
  assert.notEqual(identity(p, '202702'), identity({ ...p, programme: 'MSAI' }, '202702'))
})
test('日期、复合星期、12/24 小时制、学校的 15:04 PM', () => {
  assert.equal(parseDay('TR'), 'TR')
  assert.equal(parseDay('周二 / 周四'), 'TR')
  assert.equal(parseDay('THU, SUN'), 'RU')
  assert.equal(parseDay('Wed Fri'), 'WF')
  assert.equal(parseAsOf('As of December 26, 2026 15:04 PM'), '2026-12-26 15:04')
  assert.equal(parseAsOf('As of August 3, 2026 2:04 PM'), '2026-08-03 14:04')
  assert.equal(normalizeDate('4/1/2027'), '2027-01-04')
  assert.throws(() => normalizeDate('29/02/2027'))
  assert.throws(() => normalizeClock('24:05'))
  assert.equal(normalizeClock('12:10 am'), '00:10')
  assert.equal(firstOnOrAfter('2027-01-11', 'T'), '2027-01-12')
})
test('半开区间、分段教学、无共同上课日和待定时间均能区分', () => {
  assert.equal(overlap(meet(), meet({ start: '11:50', end: '15:00' })), false)
  assert.equal(overlap(meet(), meet({ start: '11:49', end: '14:00' })), true)
  assert.equal(overlap(meet({ to: '2027-02-01' }), meet({ from: '2027-02-02' })), false)
  assert.equal(overlap(meet({ to: '2027-02-02' }), meet({ from: '2027-02-01' })), false)
  assert.equal(overlap(meet({ to: '2027-02-03' }), meet({ from: '2027-02-01' })), true)
  assert.equal(overlap(meet(), meet({ days: 'TR' })), false)
  assert.equal(overlap(meet(), meet({ start: '', end: '' })), false)
  assert.equal(happens(meet(), 'W', '2027-01-04'), false)
  assert.equal(happens(meet(), 'W', '2027-01-11'), true)
})
test('日期冲突算法与逐日枚举交叉核对', () => {
  const base = dateStamp('2027-01-01')
  const d = (n: number) => dayISO(base + n * DAY)
  for (let a = 0; a < 15; a++)
    for (let b = 0; b < 15; b++)
      for (let c = 1; c < 10; c++) {
        const am = meet({ days: dayKeys[a % 7] + dayKeys[(a + 2) % 7], from: d(a), to: d(a + c) })
        const bm = meet({ days: dayKeys[b % 7] + dayKeys[(b + 4) % 7], from: d(b), to: d(b + 5) })
        let expected = false
        for (let i = Math.max(a, b); i <= Math.min(a + c, b + 5); i++) {
          const k = dayKeys[(new Date(d(i)).getUTCDay() + 6) % 7]
          if (am.days.includes(k) && bm.days.includes(k)) expected = true
        }
        assert.equal(overlap(am, bm), expected)
      }
})
test('换班、零学分配套与学分去重', () => {
  const lab = item({ crn: '70001', label: 'T01', credits: 0 })
  const lab2 = item({ crn: '70002', label: 'T02', credits: 0 })
  assert.equal(replacement([w], alt), w)
  assert.deepEqual(togglePick([w, lab], alt), [lab.section.crn, alt.section.crn])
  assert.deepEqual(togglePick([w, lab], lab2), [w.section.crn, lab2.section.crn])
  assert.deepEqual(togglePick([w, lab], lab), [w.section.crn])
  assert.equal(totals([w, lab, alt]).credits, 3)
  assert.equal(totals([w, lab, alt]).courses, 1)
})
test('周视图避让重叠时段，多个地点与时段不覆盖', () => {
  const v = item({ crn: '73001', meetings: [meet({ days: 'MW', start: '10:00' })] })
  const blocks = arrange([w, v], '')
  assert.equal(blocks.length, 3)
  assert.deepEqual(
    blocks.filter((b) => b.day === 2).map((x) => x.columns),
    [2, 2],
  )
  assert.equal(new Set(blocks.filter((b) => b.day === 2).map((x) => x.column)).size, 2)
})
test('真实 AIMS 详情、换行和日期续行', () => {
  const [x, y] = readJSON<string[]>(resolve('tests/fixtures/aims-paste.json'))
  const one = parseText(x, '202702', prog)
  assert.equal(one.courses[0].sections.length, 5)
  assert.equal(makeCandidates(one, p, prog)[0].sections.length, 3)
  const two = parseText(y, '202702', prog)
  assert.deepEqual(
    two.courses[0].sections.map((s) => s.meetings.length),
    [3, 3],
  )
  assert.equal(two.courses[0].sections[0].meetings[1].end, '20:50')
  assert.throws(() => parseText(x, '202609', prog), /切换/)
  assert.throws(
    () => parseText('Subject\tCourse\tTitle\tCap\tAvail\nIS\t6423\tTest\t60\t50', '202702', prog),
    /总表/,
  )
})
test('标准 CSV 可往返，多个房间合并；空值、满额和余位不混用', () => {
  const parsed = parseText(toCSV(rowsForPlan(plan)), '202702', prog)
  assert.equal(parsed.courses[0].sections[0].crn, w.section.crn)
  const csv =
    '课号,课程名,CRN,班别,星期,时间,容量,余位,学分,教室\nIS6423,名字,12345,S01,R,09:00 - 11:50,80,Full,3,LI 21\nIS6423,名字,12345,S01,R,09:00 - 11:50,80,Full,3,LI 22'
  const s = parseText(csv.replace('星期,时间', '星期,上课时间'), '202702', prog).courses[0].sections[0]
  assert.equal(s.meetings.length, 1)
  assert.equal(s.meetings[0].room, 'LI 21 / LI 22')
  assert.equal(s.available, 0)
  assert.equal(
    parseText('Course Code,CRN,Section\nIS6423,12345,S01', '202702', prog).courses[0].sections[0].available,
    null,
  )
  assert.equal(parseText(sampleCSV('202702'), '202702', prog).courses[0].code, 'TEST5001')
})
test('错学期、异常空位、重复 CRN 和日期错误拒绝整批导入', () => {
  const csv =
    'Course Code,CRN,Section,Capacity,Available,Day,Time,Term\nIS6423,12345,S01,80,11,R,09:00 - 11:50,202702'
  for (const bad of [
    csv.replace(',11,', ',81,'),
    csv.replace(',11,', ',-1,'),
    csv.replace('09:00', '12:00'),
    csv.replace('202702', '202609'),
    csv.replace('12345', 'bad'),
    csv.replace(',R,', ',Z,'),
    csv + '\nIS5555,12345,S01,80,11,R,09:00 - 11:50,202702',
  ])
    assert.throws(() => parseText(bad, '202702', prog))
  assert.throws(() => mergeSchedule(schedule, { ...schedule, term: '202609' }))
  assert.throws(() => mergeSchedule(schedule, { ...schedule, courses: [{ ...w.course, code: 'BAD5001' }] }))
  assert.throws(() => parseText(JSON.stringify(schedule), '202702', { ...prog, id: 'MSAI' } as Programme))
  assert.equal(parseText(JSON.stringify(schedule), '202702', prog).courses.length, 13)
})
test('日历按香港时区展开，不把待定时段伪装全天事件；CSV 防公式解释', () => {
  const { content, count, omitted } = toCalendar({
    ...plan,
    items: [w, item({ crn: '88888', meetings: [meet({ days: '', start: '', end: '' })] })],
  })
  assert.equal(count, 1)
  assert.equal(omitted, 1)
  assert.match(content, /DTSTART:20270113T010000Z/)
  assert.match(content, /BYDAY=WE/)
  for (const l of content.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75)
  assert.ok(toCSV([['=HYPERLINK("hi")']]).includes("'=HYPERLINK"))
})
import { suggest, defaultLimits } from '../src/domain/suggest'
test('自动组合按余位、网选及日期去冲突，保留时间待定班', () => {
  const candidates = makeCandidates(schedule, p, prog, true)
  const courseCodes = ['IS6423', 'IS6620', 'IS6640', 'MS6219', 'IS5542']
  const out = suggest(candidates, courseCodes, [map.get('10626')!], defaultLimits)
  assert.equal(out.plans.length, 3)
  for (const plan of out.plans) {
    assert.equal(plan.items.length, 6)
    assert.equal(totals(plan.items).clashes.length, 0)
    assert.ok(plan.items.some((v) => v.section.crn === '10626'))
    assert.ok(
      plan.items
        .filter((v) => v.section.crn !== '10626')
        .every((v) => v.section.web === 'Y' && Number(v.section.available) > 0),
    )
  }
  assert.match(suggest(candidates, courseCodes, [], { ...defaultLimits, weekdays: true }).error, /IS5542/)
  const tight = suggest(candidates, courseCodes, [], defaultLimits, 1)
  assert.equal(tight.limited, true)
  assert.equal(tight.plans.length, 0)
  assert.match(suggest(candidates, ['EF5560', 'MKT6614'], [], defaultLimits).error, /时间/)
})
import { annualSummary } from '../src/domain/annual'
test('学年进度只使用明确且不交叉的学分组，同课跨期提示', () => {
  const x = annualSummary(prog, [plan, { ...plan, term: '202609', items: [w, extra] }])
  assert.equal(x.credits, 6)
  assert.equal(x.groups.length, 3)
  assert.equal(x.groups.find((c) => c.name === 'AI 核心')?.amount, 3)
  assert.deepEqual(x.repeated, ['IS6423'])
  assert.deepEqual(x.outside, ['IS6924'])
  const bis = readJSON<ImportPackage>(resolve('tests/fixtures/multi-stream.json'))
  assert.equal(annualSummary(bis.programme!, []).groups.length, 0)
})
test('仅导入班次余位时，原教师、地点、时间和网选条件仍然存在', () => {
  const next = parseText(
    'Course Code,CRN,Section,Available,As Of\nIS6423,15096,S01,18,2026-12-26 16:00',
    '202702',
    prog,
  )
  const patched = sectionMap(mergeSchedule(schedule, next)).get('15096')!
  assert.equal(patched.section.available, 18)
  assert.equal(patched.section.capacity, 115)
  assert.deepEqual(patched.section.meetings, w.section.meetings)
  assert.deepEqual(patched.section.notes, w.section.notes)
  assert.equal(patched.section.web, 'Y')
  assert.equal(w.section.available, 34)
})
test('应用在香港凌晨课程中也按真实 UTC 周期导出', () => {
  const dawn = item({ meetings: [meet({ start: '07:00', end: '08:50', days: 'M' })] })
  const ics = toCalendar({ ...plan, items: [dawn] })
  assert.match(ics.content, /DTSTART:20270110T230000Z/)
  assert.match(ics.content, /BYDAY=SU/)
})
