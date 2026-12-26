import type { Programme, Plan, Requirement } from './model'
import { isExclusion } from './catalogueRules'
import { byCredits, courseGroup, type GroupTone } from './courseGroups'

export type YearEntry = Pick<Plan, 'term' | 'items'>
export type Goal = { name: string; target: number; amount: number; group: string; tone: GroupTone }
export function creditTarget(text: string) {
  const v = text
    .trim()
    .match(
      /^(?:(?:[•·]\s*)?Master[^\d\n]*?[-–]\s*|[A-Z]\/\s*Programme Requirements for [A-Z]+\s*\(\s*)?(\d{1,3}(?:\.\d+)?)\s*(?:credit units?|CUs?)?\s*\)?$/i,
    )
  return v && Number(v[1]) > 0 ? Number(v[1]) : null
}
export const goalName = (name: string) =>
  name === 'AI 核心' ? 'AI Core' : name === '商业核心' ? 'Business Core' : name
const rounded = (n: number) => Math.round(n * 100) / 100

/** Match fixed, non-overlapping catalogue pools. Ranges, pathways and minimum-only
 * clauses need an individual review, even if a number happens to match the total. */
function fixedGoal(req: Requirement): Omit<Goal, 'amount'> | null {
  if (req.groups.length !== 1) return null
  const group = req.groups[0].trim()
  const heading = group.replace(/^\d+\.\s*/, '')
  const standard = heading.match(
    /^(AI Group|Business Group|Core Courses?|Electives?|Elective Courses?)\s*:?\s*\(\s*(\d+(?:\.\d+)?)\s*(?:credits?|credit units?|CUs?)(?: from the courses within this group)?\s*\)$/i,
  )
  const coreChoice = heading.match(
    /^Core Electives?\s*\(\s*choose (two from below|1 out of 2)\s*;\s*(\d+(?:\.\d+)?) credit units?\s*\)$/i,
  )
  const electivePool = heading.match(
    /^Students? are required to complete a total of (\d+(?:\.\d+)?) credits? of courses from the list of elective courses below:?$/i,
  )
  const { tone } = courseGroup(req)
  if (coreChoice) {
    // The stated number of courses must be enforced by the per-course credit caps.
    const target = Number(coreChoice[2])
    const n = /^two/i.test(coreChoice[1]) ? 2 : 1
    if (tone !== 'elective' || req.credits === null || req.credits * n !== target) return null
    return { group, name: '核心选修', tone, target }
  }
  if (electivePool && tone === 'elective')
    return { group, name: '选修课', tone, target: Number(electivePool[1]) }
  if (!standard || tone === 'other') return null
  const names = { ai: 'AI 核心', business: '商业核心', core: '核心课', elective: '选修课' }
  return { group, name: names[tone], tone, target: Number(standard[2]) }
}

export function annualSummary(prog: Programme, plans: readonly YearEntry[]) {
  const all = new Map<string, Set<string>>()
  const creditMap = byCredits(plans.flatMap((p) => p.items))
  for (const plan of plans)
    for (const { course: c } of plan.items) {
      const terms = all.get(c.code) ?? new Set<string>()
      terms.add(plan.term)
      all.set(c.code, terms)
    }
  const repeated = [...all.keys()].filter((k) => all.get(k)!.size > 1)
  const unique = new Map(prog.courses.map((c) => [c.code, c]))
  const eligible = [...unique.values()].filter((c) => !isExclusion(c))
  const valid = new Set(eligible.map((c) => c.code))
  const outside = [...all.keys()].filter((code) => !valid.has(code))
  const unknown = plans
    .flatMap((p) => p.items)
    .filter((x) => x.section.credits === null && !creditMap.get(x.course.code))
    .map((x) => x.course.code)
  const earned = (code: string, max: number | null) => Math.min(creditMap.get(code) ?? 0, max ?? Infinity)
  const inPool = rounded(eligible.reduce((sum, c) => sum + earned(c.code, c.credits), 0))

  const byGroup = new Map<string, Goal>()
  let simple = !!eligible.length && unique.size === prog.courses.length
  for (const req of eligible) {
    const goal = fixedGoal(req)
    if (!goal || (goal.target === 0 && req.credits !== 0)) {
      simple = false
      break
    }
    if (goal.target === 0) continue
    const row = byGroup.get(goal.group) ?? { ...goal, amount: 0 }
    if (row.name !== goal.name) simple = false
    row.amount = rounded(row.amount + earned(req.code, req.credits))
    byGroup.set(goal.group, row)
  }
  const grouped = [...byGroup.values()]
  const graduated = creditTarget(prog.credits)
  if (
    rounded(grouped.reduce((n, g) => n + g.target, 0)) !== graduated ||
    grouped.some((g) => !g.target) ||
    new Set(grouped.map((g) => g.name)).size !== grouped.length
  )
    simple = false
  const groups = simple ? grouped : []
  const counted = groups.length
    ? rounded(groups.reduce((sum, g) => sum + Math.min(g.amount, g.target), 0))
    : inPool
  const remaining = graduated !== null ? rounded(Math.max(0, graduated - counted)) : null
  const credits = rounded([...creditMap.values()].reduce((n, v) => n + v, 0))
  return {
    target: graduated,
    counted,
    remaining,
    unknown: [...new Set(unknown)],
    inPool,
    credits,
    distinct: all.size,
    outside,
    repeated,
    groups,
  }
}
