import type { Programme, Schedule, Profile, Section, ImportPackage } from './model'
import { assess } from './planner'
export const programmePath = (p: Pick<Programme, 'cohort' | 'id'>, term: string) =>
  `v1/${p.cohort}/${p.id.replaceAll('/', '_').replaceAll('(', '-').replaceAll(')', '')}/${term}.json`
export function matchesPositive(section: Section, id: string) {
  return section.notes.some(
    (n) =>
      /^only for programme\s*:/i.test(n) &&
      n
        .slice(n.indexOf(':') + 1)
        .toUpperCase()
        .split(/[,，;\s]+/)
        .includes(id.toUpperCase()),
  )
}
export function isolate(programme: Programme, schedule: Schedule): ImportPackage {
  const p: Profile = {
    programme: programme.id,
    registration: programme.id,
    cohort: programme.cohort,
    stream: '',
    major: '',
  }
  const ids = new Set(programme.courses.map((c) => c.code))
  const aliases = programme.id === 'MSBISA' ? ['MSBISA', 'MSBISB'] : [programme.id]
  const courses = schedule.courses.flatMap((course) => {
    const pool = ids.has(course.code)
    if (!pool && !course.sections.some((s) => aliases.some((a) => matchesPositive(s, a)))) return []
    const sections = course.sections.filter((s) =>
      aliases.some((registration) => {
        const status = assess(s, { ...p, registration }, programme)
        return (pool || status.direct) && !status.blocked.length
      }),
    )
    if (!sections.length && !pool) return []
    return [{ ...course, sections }]
  })
  return { schema: 'cityu.schedule/v1', term: schedule.term, programme, courses }
}
