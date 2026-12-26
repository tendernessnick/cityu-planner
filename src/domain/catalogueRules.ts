import type { Programme, Requirement } from './model'

/** Explicit same-semester rules, reviewed against the specified admission catalogue.
 * No course is made available by these rules. AIMS still determines the section pool.
 */
export function sameTermLimits(programme: Pick<Programme, 'cohort' | 'id'>, code: string): string[] {
  if (programme.cohort !== 2026) return []
  if (programme.id === 'MARCH2') {
    // https://www.cityu.edu.hk/catalogue/pg/202627/programme/MARCH2.htm — 1.A
    const studios = ['CA5150', 'CA5152', 'CA5160', 'CA5201']
    const thesis = ['CA6164', 'CA6304']
    if (studios.includes(code)) return [...studios.filter((x) => x !== code), ...thesis]
    if (thesis.includes(code)) return studios
  }
  return []
}

export function catalogueConflict(programme: Pick<Programme, 'cohort' | 'id'>, codes: string[]) {
  const selected = [...new Set(codes)]
  for (const [i, code] of selected.entries()) {
    const no = sameTermLimits(programme, code)
    const other = selected.slice(i + 1).find((v) => no.includes(v))
    if (other) return code + ' 与 ' + other + ' 按本届培养方案不能同学期修读'
  }
  return ''
}
export const isExclusion = (c: Requirement) =>
  c.groups.length > 0 && c.groups.every((g) => g.includes('排除清单'))
