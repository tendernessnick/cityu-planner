import type { Requirement, Programme, Profile, Item } from './model'

export type GroupTone = 'ai' | 'business' | 'core' | 'elective' | 'other'
export type CourseGroup = { id: string; label: string; tone: GroupTone; title: string }
const make = (label: string, tone: GroupTone, title: string, id = label): CourseGroup => ({
  id,
  label,
  tone,
  title,
})

// Only use actual heading text to interpret the role. Keep exact catalogue headings in the detail.
export function courseGroup(req?: Requirement, profile?: Profile): CourseGroup {
  const raw = req?.groups ?? []
  const title = raw.join(' / ')
  if (!req) return make('目录外', 'other', '未列入本届培养方案')
  if (raw.some((h) => /\bAI (?:Group|Core)\b/i.test(h))) return make('AI Core', 'ai', title, 'ai')
  if (raw.some((h) => /\bBusiness (?:Group|Core)\b/i.test(h)))
    return make('Business Core', 'business', title, 'business')
  const named: Record<string, RegExp> = {
    PA: /Professional Accounting Stream/i,
    CG: /Corporate Governance Stream/i,
    IAM: /Information Analytics Management/i,
    QAB: /Quantitative Analysis for Business/i,
  }
  const stream = profile?.stream ?? ''
  const match = named[stream] ? raw.filter((v) => named[stream].test(v)) : []
  const active = match.length === 1 ? match[0] : title
  const role =
    match.length === 1 && /Elective|Optional/i.test(active)
      ? '选修'
      : match.length === 1 && /\bCore\b/i.test(active)
        ? '核心'
        : req.kind
  if (/\bCore Electives?\b/i.test(active)) return make('核心选修', 'elective', title)
  if (/\bRequired Electives?\b/i.test(active)) return make('指定选修', 'elective', title)
  // An explicit, single catalogue heading is more informative than a generic classification.
  if (raw.length === 1 && /^(?:\d+\.\s*)?Elective Courses?\s*:?\s*\(/i.test(active))
    return make('选修课', 'elective', title)
  if (role === '核心') {
    if (/Common Core/i.test(active)) return make('共同核心', 'core', title)
    if (/Programme Core/i.test(active)) return make('专业核心', 'core', title)
    if (/Stream|Track|Cluster/i.test(active)) {
      const short =
        active.match(/\((IAM|QAB|CPM|DCM)\)\s*Stream/i)?.[1] ??
        (/Professional Accounting Stream/i.test(active)
          ? 'PA'
          : /Corporate Governance Stream/i.test(active)
            ? 'CG'
            : '')
      return make(short ? short + ' 核心' : '方向核心', 'core', title)
    }
    return make('核心课', 'core', title)
  }
  if (role === '选修') {
    if (/Stream|Track|Cluster/i.test(active)) return make('方向选修', 'elective', title)
    return make('选修课', 'elective', title)
  }
  if (/substitute/i.test(active)) return make('替代课', 'other', title)
  if (/Global Learning/i.test(active)) return make('全球学习', 'other', title)
  if (/Stream|Track|Cluster/i.test(active)) return make('方向课', 'other', title)
  return make('专业课', 'other', title)
}
export function hasSplitCore(prog: Programme) {
  const types = new Set(prog.courses.map((c) => courseGroup(c).id))
  return types.has('ai') && types.has('business')
}
export function hasSeparateCoreElectives(prog: Programme) {
  const labels = new Set(prog.courses.map((c) => courseGroup(c).label))
  return labels.has('核心选修') && labels.has('选修课')
}
export function byCredits(items: Item[]) {
  const best = new Map<string, number>()
  for (const item of items)
    best.set(item.course.code, Math.max(best.get(item.course.code) ?? 0, item.section.credits ?? 0))
  return best
}
