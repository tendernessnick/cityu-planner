import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { packets, root, readJSON } from '../scripts/paths'
import { annualSummary, creditTarget, goalName } from '../src/domain/annual'
import { courseGroup } from '../src/domain/courseGroups'
import { programmePath } from '../src/domain/distribution'
import type { ImportPackage, Item, Programme } from '../src/domain/model'
import type { Directory } from '../src/domain/storage'
const packet = (id: string, term = '202702') =>
  readJSON<ImportPackage>(resolve(packets, programmePath({ id, cohort: 2026 }, term)))
const a = packet('MSAIB', '202609'),
  b = packet('MSAIB')
const programme = b.programme!
function section(pack: ImportPackage, pair: string): Item {
  const [code, label] = pair.split(' ')
  const course = pack.courses.find((c) => c.code === code)!
  assert.ok(course, pair)
  const section = course.sections.find((s) => s.label === label)!
  assert.ok(section, pair)
  return { course, section }
}
const selections = (pack: ImportPackage, pairs: string[]) => ({
  term: pack.term,
  items: pairs.map((key) => section(pack, key)),
})
const first = selections(a, ['IS5113 S61', 'MS5215 CA2', 'EF5560 S61', 'IS6400 S01', 'IS6335 S63'])
const second = selections(b, ['IS5542 S02', 'IS6423 S61', 'MS6219 CB2'])
test('主页样例八个班次精确还原，学年顺序、重复班次与额外开放均不抬高进度', () => {
  const base = annualSummary(programme, [first, second])
  assert.deepEqual(
    [base.credits, base.counted, base.target, base.remaining, base.distinct],
    [24, 24, 30, 6, 8],
  )
  assert.deepEqual(
    base.groups.map((g) => [goalName(g.name), g.amount, g.target]),
    [
      ['AI Core', 9, 9],
      ['Business Core', 9, 9],
      ['选修课', 6, 12],
    ],
  )
  assert.deepEqual(annualSummary(programme, [second, first, second]), base)
  const excess = annualSummary(programme, [first, second, selections(b, ['MGT6310 S64', 'IS6924 S61'])])
  assert.equal(excess.groups[1].amount, 12)
  assert.deepEqual(excess.outside, ['IS6924'])
  assert.equal(excess.counted, 24)
  assert.equal(excess.remaining, 6)
  const met = annualSummary(programme, [second, first, selections(b, ['IS6640 S01', 'IS6620 S01'])])
  assert.deepEqual([met.counted, met.remaining], [30, 0])
})
test('同课取单个班次实际学分并以目录为上限，未知学分不会推算为已修', () => {
  const s = section(b, 'IS6423 S61')
  const row = (credits: number | null) => ({ ...s, section: { ...s.section, credits } })
  const calc = (...items: Item[]) => annualSummary(programme, [{ term: b.term, items }])
  assert.deepEqual(calc(row(null)).unknown, ['IS6423'])
  assert.equal(calc(row(null)).counted, 0)
  assert.equal(calc(row(0), row(1.5), row(0)).counted, 1.5)
  assert.deepEqual(calc(row(null), row(3)).unknown, [])
  assert.equal(calc(row(9)).counted, 3)
  const dup = { ...programme, courses: [...programme.courses, ...programme.courses] }
  assert.equal(annualSummary(dup, [first, second]).counted, 24)
  assert.equal(annualSummary(dup, [first, second]).groups.length, 0)
})
test('明确分组按每个专业解释，核心选修和普通选修分开，零学分自选不产生分母', () => {
  for (const [id, expected] of Object.entries({
    MSVC: [24, 6, 6],
    MAGBM: [24, 3, 3],
    MSDS1: [15, 15],
    'EMBA(T)': [28, 12],
    MSBME1: [30],
    'MSAF(BNAI)': [30],
  })) {
    const p = packet(id).programme!
    const goals = annualSummary(p, []).groups
    assert.deepEqual(
      goals.map((g) => g.target),
      expected,
      id,
    )
    if (id === 'MSVC' || id === 'MAGBM')
      assert.deepEqual(
        goals.map((g) => g.name),
        ['核心课', '核心选修', '选修课'],
      )
  }
  const emba = packet('EMBA(T)').programme!
  assert.equal(courseGroup(emba.courses.find((c) => c.code === 'FB5828P')).tone, 'elective')
  const choice = packet('MAGBM').programme!
  const credits = annualSummary(choice, [selections(b, ['IS5542 S02'])])
  assert.deepEqual(
    credits.groups.map((g) => g.amount),
    [0, 3, 0],
  )
})
test('学分范围、分流、豁免、组别重复和总量不符均不猜测目标', () => {
  assert.equal(creditTarget('30 or 31'), null)
  assert.equal(creditTarget('Without exemption: 33'), null)
  for (const id of ['MSPACG', 'MSFMS1', 'LLMARBDR', 'MSSDS1', 'MSMI'])
    assert.equal(annualSummary(packet(id).programme!, []).groups.length, 0, id)
  for (const p of [
    { ...programme, credits: '31' },
    { ...programme, courses: programme.courses.map((c) => ({ ...c, groups: [...c.groups, 'Track B'] })) },
    {
      ...programme,
      courses: programme.courses.map((c) => ({
        ...c,
        groups: c.groups.map((g) => g.replace('9 credit units)', '9 credit units or more)')),
      })),
    },
  ]) {
    assert.equal(annualSummary(p, []).groups.length, 0)
  }
})
test('三学期分组和筛选一致，目标总和正确，不给未公布课程的招生条目计算进度', () => {
  const directory = readJSON<Directory>(resolve(root, 'public/data/directory.json'))
  let grouped = 0,
    numeric = 0
  const table = (p: Programme) => annualSummary(p, []).groups.map((g) => [g.name, g.group, g.target])
  for (const x of directory.programmes) {
    const prog = packet(x.id).programme!
    const info = annualSummary(prog, [])
    if (info.target) numeric++
    if (info.groups.length) {
      grouped++
      assert.equal(
        info.groups.reduce((n, g) => n + g.target, 0),
        info.target,
      )
      for (const g of info.groups) {
        assert.ok(g.target > 0)
        const relevant = prog.courses.filter((c) => c.groups.includes(g.group))
        assert.ok(relevant.length)
        for (const req of relevant) {
          assert.equal(courseGroup(req).tone, g.tone, x.id + ' ' + req.code)
          if (g.name === '核心选修') assert.equal(courseGroup(req).label, g.name)
        }
      }
    }
    for (const term of directory.terms)
      assert.deepEqual(table(packet(x.id, term).programme!), table(prog), x.id + ' ' + term)
  }
  assert.deepEqual([grouped, numeric], [29, 61])
  for (const x of directory.upcoming) assert.deepEqual(annualSummary(x, []).groups, [])
})
