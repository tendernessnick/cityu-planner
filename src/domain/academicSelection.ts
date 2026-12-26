import type { Item, LocalData, Profile, Programme, Schedule } from './model'
import { identity, termCodes, termName, termYear } from './model'
import { sectionMap, pickItems } from './planner'
import { overlap } from './time'
import { loadSemester, type Directory } from './storage'

export type TermDraft = { term: string; items: Item[]; missing: number }
export type OtherIssue = {
  term: string
  code: string
  kind: '重复' | '互斥' | '时间重叠' | '待核对'
  short: string
  message: string
}
export type YearCheck = {
  terms: TermDraft[]
  byCode: Map<string, string[]>
  issues: Map<string, OtherIssue>
  missing: string[]
}

export function otherDrafts(state: Pick<LocalData, 'drafts'>, profile: Profile, term: string) {
  return termCodes(termYear(term))
    .filter((t) => t !== term)
    .flatMap((t) => {
      const crns = state.drafts[identity(profile, t)] || []
      return crns.length ? [{ term: t, crns }] : []
    })
}

// Only request other terms with active draft CRNs. Alternative saved plans stay independent.
export async function readOtherDrafts(
  state: LocalData,
  profile: Profile,
  term: string,
  programme: Programme,
  directory: Directory,
  signal: AbortSignal,
): Promise<TermDraft[]> {
  return Promise.all(
    otherDrafts(state, profile, term).map(async (entry) => {
      const snapshot = await loadSemester(programme, entry.term, false, directory, state.imports, signal)
      const selected = pickItems(sectionMap(snapshot.schedule), entry.crns)
      return { term: entry.term, items: selected, missing: entry.crns.length - selected.length }
    }),
  )
}
const explicitExclusion = (text: string, code: string) => {
  const list = text
    .toUpperCase()
    .trim()
    .split(/[\s,;/，；]+/)
  return (
    list.length > 0 && list.every((v) => /^[A-Z]{1,9}\d{3,5}[A-Z0-9]{0,4}$/.test(v)) && list.includes(code)
  )
}
export function crossIssue(item: Item, others: TermDraft[]): OtherIssue | undefined {
  const { course, section } = item
  for (const { term, items } of others) {
    if (items.some((x) => x.course.code === course.code)) {
      const short = termName(term) + '已选'
      return {
        term,
        code: course.code,
        kind: '重复',
        short,
        message: course.code + ' 已在' + termName(term) + '的草稿中。要改到本学期，请先移除原学期的班次。',
      }
    }
  }
  for (const { term, items } of others)
    for (const other of items) {
      const code = other.course.code
      if (
        explicitExclusion(course.exclusive, code) ||
        explicitExclusion(other.course.exclusive, course.code)
      )
        return {
          term,
          code,
          kind: '互斥',
          short: termName(term) + '互斥',
          message: course.code + ' 与' + termName(term) + '已选的 ' + code + ' 互斥，请核对 AIMS。',
        }
      // The same CRN can be reused next term. Only compare dated meetings across terms.
      if (
        section.meetings.some(
          (m) => m.from && m.to && other.section.meetings.some((n) => n.from && n.to && overlap(m, n)),
        )
      )
        return {
          term,
          code,
          kind: '时间重叠',
          short: '跨学期撞课',
          message:
            course.code +
            ' ' +
            section.label +
            ' 与' +
            termName(term) +
            '的 ' +
            code +
            ' ' +
            other.section.label +
            ' 有实际重叠的上课日期和时间。',
        }
    }
  return undefined
}
export function checkYear(schedule: Schedule, others: TermDraft[]): YearCheck {
  const byCode = new Map<string, string[]>()
  for (const { term, items } of others) {
    for (const code of new Set(items.map((x) => x.course.code))) {
      byCode.set(code, [...(byCode.get(code) ?? []), term])
    }
  }
  const missing = others.filter((o) => o.missing > 0).map((o) => o.term)
  const issues = new Map<string, OtherIssue>()
  if (others.length)
    for (const item of sectionMap(schedule).values()) {
      const conflict = crossIssue(item, others)
      if (conflict) issues.set(item.section.crn, conflict)
    }
  return { terms: others, byCode, issues, missing }
}
export function yearErrors(items: Item[], check: YearCheck) {
  const errors = new Set<string>()
  for (const { section } of items) {
    const issue = check.issues.get(section.crn)
    if (issue) errors.add(issue.message)
  }
  for (const term of check.missing)
    errors.add(termName(term) + '有旧班次无法读取，请切换到该学期重试或处理失效记录，再核对跨学期冲突。')
  return [...errors]
}
export function wholeYearIssues(terms: TermDraft[]) {
  const messages = new Set<string>()
  for (const [i, entry] of terms.entries()) {
    for (const item of entry.items) {
      const issue = crossIssue(item, terms.slice(0, i))
      if (issue)
        messages.add(
          issue.kind === '重复'
            ? item.course.code +
                ' 同时出现在' +
                termName(issue.term) +
                '和' +
                termName(entry.term) +
                '，请只保留一个学期。'
            : issue.message,
        )
    }
  }
  return [...messages]
}
