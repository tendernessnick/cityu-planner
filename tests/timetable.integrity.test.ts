/** Independent day-by-day expansion. No production date/filter functions for the expected result. */
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { resolve } from 'node:path'
import { packets, root, readJSON } from '../scripts/paths'
import type { Programme, ImportPackage, Item, Plan, Meeting } from '../src/domain/model'
import { defaultProfile } from '../src/domain/model'
import { happens, clash } from '../src/domain/time'
import { toCalendar } from '../src/domain/export'
import { crossIssue } from '../src/domain/academicSelection'
import { programmePath } from '../src/domain/distribution'
const dir = readJSON<{ programmes: Programme[]; terms: string[] }>(
  resolve(root, 'public/data/directory.json'),
)
const dayMs = 24 * 60 * 60 * 1000
const off = new Set([
  '2026-09-26',
  '2026-10-01',
  '2026-10-03',
  '2026-10-19',
  '2026-12-25',
  '2026-12-26',
  '2027-01-01',
  '2027-02-05',
  '2027-02-06',
  '2027-02-07',
  '2027-02-08',
  '2027-02-09',
  '2027-02-10',
  '2027-02-11',
  '2027-03-26',
  '2027-03-27',
  '2027-03-29',
  '2027-04-05',
  '2027-05-01',
  '2027-05-13',
  '2027-06-09',
  '2027-07-01',
])
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const asTime = (ics: string) =>
  Date.parse(ics.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'))
function expected(m: Meeting) {
  const instants: string[] = []
  if (!m.days || !m.start || !m.end || !m.from || !m.to) return instants
  const begin = Date.parse(m.from),
    finish = Date.parse(m.to)
  for (let t = begin; t <= finish; t += dayMs) {
    const d = iso(t)
    const dow = new Date(t).getUTCDay()
    const name = 'UMTWRFS'[dow]
    if (!m.days.includes(name)) continue
    const scheduled = !(finish - begin >= 14 * dayMs && off.has(d))
    const monday = iso(t - ((dow + 6) % 7) * dayMs)
    assert.equal(happens(m, name, monday), scheduled, d + ' 周视图星期/日期校验')
    if (scheduled)
      instants.push(
        Date.parse(d + 'T' + m.start + ':00+08:00') + '|' + Date.parse(d + 'T' + m.end + ':00+08:00'),
      )
  }
  return instants
}
function decode(ics: string) {
  const unfolded = ics.replace(/\r\n[ \t]/g, '')
  const all: string[] = []
  for (const part of unfolded.matchAll(/BEGIN:VEVENT\r\n([\s\S]+?)END:VEVENT/g)) {
    const get = (key: string) =>
      part[1]
        .split('\r\n')
        .find((l) => l.startsWith(key + ':'))
        ?.slice(key.length + 1) || ''
    const start = asTime(get('DTSTART')),
      end = asTime(get('DTEND'))
    const r = get('RRULE')
    const until = r ? asTime(r.split('UNTIL=')[1]) : start
    assert.ok(Number.isFinite(until) && end > start && until >= start)
    if (r)
      assert.ok(
        r.includes('BYDAY=' + ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][new Date(start).getUTCDay()]),
      )
    const skip = new Set(get('EXDATE').split(',').filter(Boolean).map(asTime))
    for (let x = start; x <= until; x += 7 * dayMs) if (!skip.has(x)) all.push(x + '|' + (x + end - start))
  }
  return all
}
const all = dir.programmes.map((p) =>
  dir.terms.map((term) => {
    const pack = readJSON<ImportPackage>(resolve(packets, programmePath(p, term)))
    return {
      term,
      items: pack.courses.flatMap((course) => course.sections.map((section) => ({ course, section }))),
      missing: 0,
    }
  }),
)
test('在全部授课型硕士班次上逐日核对周视图、香港时区日历与同学期冲突', () => {
  const key = (term: string, i: Item) => term + '-' + i.section.crn
  const dates = new Map<string, number[][]>()
  let pairs = 0,
    events = 0
  for (const plans of all)
    for (const { term, items } of plans) {
      for (const item of items) {
        const k = key(term, item)
        if (dates.has(k)) continue
        const predicted = item.section.meetings.flatMap(expected).sort()
        const plan: Plan = {
          term,
          profile: defaultProfile,
          id: k,
          crns: [item.section.crn],
          name: k,
          items: [item],
          updated: '',
        }
        const text = toCalendar(plan).content
        assert.deepEqual(decode(text).sort(), predicted, k + ' ' + item.course.code)
        dates.set(
          k,
          predicted.map((s) => s.split('|').map(Number)),
        )
        events += predicted.length
      }
      for (const [i, left] of items.entries())
        for (const right of items.slice(i + 1)) {
          const a = dates.get(key(term, left))!,
            b = dates.get(key(term, right))!
          const expectedOverlap = a.some(([start, end]) => b.some(([x, y]) => x < end && y > start))
          assert.equal(
            clash(left.section, right.section),
            expectedOverlap,
            key(term, left) + ' vs ' + key(term, right),
          )
          pairs++
        }
    }
  console.log('逐日核验', JSON.stringify({ distinct: dates.size, events, pairs }))
  assert.ok(dates.size > 2000 && events > 10000)
})
test('遍历每个专业跨期开设的相同课号，任何班别组合都不能重复加入', () => {
  let reverseChecks = 0
  const pairs = new Set<string>()
  for (const [i, plans] of all.entries())
    for (const term of plans)
      for (const other of plans) {
        if (term.term === other.term) continue
        for (const item of term.items)
          for (const prior of other.items) {
            if (item.course.code !== prior.course.code) continue
            pairs.add([dir.programmes[i].id, item.course.code, ...[term.term, other.term].sort()].join('|'))
            const conflict = crossIssue(item, [{ ...other, items: [prior] }])
            assert.equal(conflict?.kind, '重复')
            assert.equal(conflict.term, other.term)
            reverseChecks++
          }
      }
  console.log('跨期班次核验', JSON.stringify({ courseTermPairs: pairs.size, reverseChecks }))
  assert.ok(pairs.size > 50)
})
