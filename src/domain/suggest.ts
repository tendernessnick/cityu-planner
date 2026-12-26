import type { Candidate, Item, Meeting } from './model'
import { dayKeys } from './model'
import { clash, isScheduled, minute } from './time'
import { totals } from './planner'

export type Preference = 'compact' | 'morning' | 'evening'
export type Limits = { space: boolean; web: boolean; weekdays: boolean; prefer: Preference }
export const defaultLimits: Limits = { space: true, web: true, weekdays: false, prefer: 'compact' }
export type Suggestion = {
  items: Item[]
  days: number
  first: number
  last: number
  changes: number
  rank: number
}
type SearchResult = { plans: Suggestion[]; error: string; limited: boolean; inspected: number }
export const known = (i: Item) =>
  i.section.credits !== 0 && i.section.meetings.length > 0 && i.section.meetings.every(isScheduled)
function periodId(m: Meeting) {
  return [m.days, m.start, m.end, m.from, m.to].join(',')
}
function rank(items: Item[], old: Item[], prefer: Preference): Suggestion {
  const slots = items.flatMap((i) => i.section.meetings.filter(isScheduled))
  const days = new Set(slots.flatMap((m) => [...m.days])).size
  const first = Math.min(...slots.map((m) => minute(m.start)))
  const last = Math.max(...slots.map((m) => minute(m.end)))
  const late = slots.reduce((a, m) => a + Math.max(0, minute(m.end) - 1080) * m.days.length, 0)
  const early = slots.reduce((a, m) => a + Math.max(0, 720 - minute(m.start)) * m.days.length, 0)
  let gaps = 0
  for (const day of dayKeys) {
    const per = slots.filter((m) => m.days.includes(day)).sort((a, b) => a.start.localeCompare(b.start))
    for (let i = 1; i < per.length; i++) gaps += Math.max(0, minute(per[i].start) - minute(per[i - 1].end))
  }
  const changes = items.filter((i) =>
    old.some(
      (y) =>
        y.course.code === i.course.code &&
        y.section.credits !== 0 &&
        i.section.credits !== 0 &&
        i.section.crn !== y.section.crn,
    ),
  ).length
  const score =
    prefer === 'compact'
      ? days * 100000 + gaps * 10 + early + late
      : prefer === 'morning'
        ? (1440 - first) * 10000 + early * 2 + days * 300 + gaps
        : last * 10000 + late * 2 + days * 300 + gaps
  const remaining = items.reduce((n, i) => n + Math.min(25, i.section.available ?? 0), 0)
  return { items, days, first, last, changes, rank: score + changes * 0.05 - remaining * 0.0001 }
}
/** Search by most constrained course first. Preserve the user's zero-credit components and TBA selections. */
export function suggest(
  choices: Candidate[],
  codes: string[],
  old: Item[],
  limits: Limits,
  budget = 45000,
): SearchResult {
  const fail = (error: string): SearchResult => ({ plans: [], error, limited: false, inspected: 0 })
  if (!codes.length) return fail('请先勾选你要修读的课程。')
  const fixed = old.filter((item) => !known(item))
  const changes = old.filter(known)
  if (totals(fixed).clashes.length) return fail('当前配套班之间存在冲突，请先在课表中调整。')
  const groups = [...new Set(codes)]
    .map((code) => {
      const c = choices.find((v) => v.course.code === code)
      if (!c) return { code, options: [] }
      const eligible = c.sections
        .map((section) => ({ course: c.course, section }))
        .filter(
          (i) =>
            known(i) &&
            (!limits.space || Number(i.section.available) > 0) &&
            (!limits.web || i.section.web === 'Y') &&
            (!limits.weekdays || !i.section.meetings.some((m) => /[SU]/.test(m.days))) &&
            !fixed.some((f) => clash(f.section, i.section)),
        )
      // Prefer the existing section or more seats when two sections have the same hours.
      const value = (i: Item) =>
        (changes.some((o) => o.section.crn === i.section.crn) ? 1e6 : 0) +
        (i.section.web === 'Y' ? 1e5 : 0) +
        (i.section.available ?? -1)
      eligible.sort((a, b) => value(b) - value(a) || a.section.crn.localeCompare(b.section.crn))
      const times = new Set<string>()
      const options = eligible.filter((i) => {
        const key = i.section.meetings.map(periodId).sort().join('|')
        if (times.has(key)) return false
        times.add(key)
        return true
      })
      return { code, options }
    })
    .sort((a, b) => a.options.length - b.options.length)
  const missing = groups.filter((g) => !g.options.length).map((g) => g.code)
  if (missing.length)
    return fail(missing.join('、') + ' 没有满足当前条件且时间完整的班次。请放宽筛选，或手动选择。')
  const result: Suggestion[] = []
  const used: Item[] = [...fixed]
  const cache = new Map<string, boolean>()
  const intersects = (a: Item, b: Item) => {
    const k = a.section.crn + '|' + b.section.crn
    if (!cache.has(k)) cache.set(k, clash(a.section, b.section))
    return !!cache.get(k)
  }
  let inspected = 0,
    limited = false
  function visit(n: number) {
    if (limited) return
    if (n === groups.length) {
      const proposal = rank([...used], old, limits.prefer)
      const hasExclusive = used.some((x) => {
        const prohibited = new Set(
          x.course.exclusive?.toUpperCase().match(/[A-Z]{1,9}\d{3,5}[A-Z0-9]*/g) ?? [],
        )
        return used.some((y) => y.course.code !== x.course.code && prohibited.has(y.course.code))
      })
      if (hasExclusive) return
      if (result.length === 3 && result[2].rank <= proposal.rank) return
      result.push(proposal)
      result.sort((a, b) => a.rank - b.rank)
      if (result.length > 3) result.pop()
      return
    }
    for (const opt of groups[n].options) {
      if (++inspected > budget) {
        limited = true
        return
      }
      if (used.some((f) => intersects(opt, f))) continue
      used.push(opt)
      visit(n + 1)
      used.pop()
      if (limited) return
    }
  }
  visit(0)
  return {
    plans: result,
    inspected,
    limited,
    error: result.length
      ? ''
      : limited
        ? '可能的班次组合较多，本轮未找到可行安排。请减少课程或调整筛选。'
        : '这些班次之间存在时间或互斥限制，未找到可行组合。请调整课程或放宽筛选。',
  }
}
