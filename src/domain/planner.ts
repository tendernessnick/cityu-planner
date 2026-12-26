import type { Candidate, Item, Programme, Profile, Schedule, Section, Status } from './model'
import { catalogueConflict } from './catalogueRules'
import { clash, conflicts, isScheduled } from './time'
import { termYear, type Requirement } from './model'
export function yearRestriction(req: Requirement | undefined, term: string, cohort: number) {
  if (!req?.remarks || !term) return ''
  const year = termYear(term) - cohort + 1
  if (year === 1 && req.remarks.some((v) => /only be taken by full-time students in the 2nd year/i.test(v)))
    return '限全日制第二学年，当前为第一学年'
  return ''
}
export function creditLabel(sections: Section[]) {
  const options = [
    ...new Set(sections.filter((s) => s.credits !== null && s.credits > 0).map((s) => Number(s.credits))),
  ].sort((a, b) => a - b)
  if (options.length) return options.join('/') + ' 学分'
  return sections.every((s) => s.credits === 0) ? '0 学分' : '学分待定'
}
import { withBase } from './section'
const label: Record<string, string> = {
  programme: '专业',
  cohort: '入学年',
  stream: '分流',
  major: '主修方向',
  college: '学院',
  department: '院系',
  degree: '学位',
}
const tokens = (s: string) =>
  s
    .toUpperCase()
    .split(/[,;，；\s]+/)
    .filter(Boolean)
export const hasReq = (s?: string) => !!(s && !/^(?:nil|none|n\/a|无|-+)$/i.test(s.trim()))
export const sortText = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[-_\s·./()]+/g, '')
export const progMatches = (p: Programme, q: string) =>
  !q.trim() ||
  [p.name, p.chinese, p.title, p.id, p.school, p.unit, ...(p.aliases ?? [])].some((s) =>
    sortText(s).includes(sortText(q)),
  )
export function assess(s: Section, p: Profile, prog: Programme): Status {
  const blocked: string[] = [],
    checks: string[] = []
  let direct = false
  const mine = (p.registration || p.programme).toUpperCase()
  const values: Record<string, string> = {
    programme: mine,
    cohort: String(p.cohort),
    stream: p.stream.toUpperCase(),
    major: p.major.toUpperCase(),
  }
  const level = prog.type === 'research' ? 'R' : 'P'
  if (s.level && !tokens(s.level).includes(level) && !/^(?:ALL|N\/A|TBA|-)$/i.test(s.level))
    blocked.push('班次层级为 ' + s.level + '，与当前学位不匹配')
  const clauses = new Map<string, Set<string>>()
  for (const raw of s.notes) {
    const m = raw
      .trim()
      .match(
        /^(only|not)\s+for\s+(programme|cohort|stream|major|college|degree|department)\s*[:：]\s*(.+)$/i,
      )
    if (!m) {
      if (raw) checks.push(raw)
      continue
    }
    const key = m[1].toLowerCase() + ' ' + m[2].toLowerCase(),
      pool = clauses.get(key) ?? new Set<string>()
    for (const t of tokens(m[3])) pool.add(t)
    clauses.set(key, pool)
  }
  for (const [key, allowed] of clauses) {
    const [mode, kind] = key.split(' '),
      choice = values[kind]
    const note = (mode === 'only' ? '仅限' : '不含') + label[kind] + ' ' + [...allowed].join('、')
    if (!choice) {
      checks.push(note)
      continue
    }
    if (mode === 'only' && kind === 'programme' && allowed.has(choice)) direct = true
    if (allowed.has(choice) === (mode === 'not')) blocked.push(note)
  }
  if (!direct && !s.level) checks.push('缺少学位层级信息')
  return { blocked, checks, direct }
}
export function makeCandidates(data: Schedule, p: Profile, prog: Programme, all = false): Candidate[] {
  const requirements = new Map(prog.courses.map((c) => [c.code, c]))
  const result: Candidate[] = []
  for (const course of data.courses) {
    const requirement = requirements.get(course.code)
    const sections: Section[] = [],
      restricted: Section[] = []
    let direct = false
    for (const section of course.sections) {
      const status = assess(section, p, prog)
      if (status.direct) direct = true
      if (status.blocked.length) restricted.push(section)
      else sections.push(section)
    }
    if (!all && !requirement && !direct) continue
    result.push({ course, requirement, sections, restricted, direct, kind: requirement?.kind ?? '其他' })
  }
  const idx = new Map(prog.courses.map((c, i) => [c.code, i]))
  const score = (c: Candidate) =>
    (c.sections.length ? 0 : 100000) + (idx.get(c.course.code) ?? (c.direct ? 2000 : 5000))
  return result.sort((a, b) => score(a) - score(b) || a.course.code.localeCompare(b.course.code))
}
export const sectionMap = (schedule: Schedule) =>
  new Map(
    schedule.courses.flatMap((course) =>
      course.sections.map((section) => [section.crn, { course, section }] as const),
    ),
  )
export const pickItems = (map: Map<string, Item>, ids: string[]) =>
  ids.flatMap((id) => {
    const item = map.get(id)
    return item ? [item] : []
  })
export const component = (section: Section) =>
  section.credits === 0 ? 'zero:' + section.label.replace(/[0-9].*$/, '').slice(0, 1) : 'main'
export function replacement(items: Item[], next: Item) {
  return items.find(
    (x) =>
      x.course.code === next.course.code &&
      component(x.section) === component(next.section) &&
      x.section.crn !== next.section.crn,
  )
}
export function conflictsWith(items: Item[], next: Item) {
  const previous = replacement(items, next)
  return items.filter((x) => x !== previous && clash(x.section, next.section))
}
export function togglePick(items: Item[], next: Item) {
  const id = next.section.crn
  const old = replacement(items, next)
  const picked = items.some((x) => x.section.crn === id)
  const filter = items.filter((x) => x.section.crn !== (picked ? id : old?.section.crn))
  return (picked ? filter : [...filter, next]).map((x) => x.section.crn)
}
export function totals(items: Item[]) {
  const byCode = new Map<string, number>()
  for (const { course, section } of items)
    byCode.set(course.code, Math.max(byCode.get(course.code) ?? 0, section.credits ?? 0))
  return {
    courses: byCode.size,
    credits: [...byCode.values()].reduce((a, b) => a + b, 0),
    unknown: items.filter((x) => x.section.credits == null).length,
    unscheduled: items.filter(
      (x) => x.section.meetings.some((m) => !isScheduled(m)) || !x.section.meetings.length,
    ).length,
    clashes: conflicts(items),
  }
}
export function planChecks(items: Item[], profile: Profile, prog: Programme, term = '') {
  const notes = new Set<string>(),
    errors = new Set<string>()
  const selectedCodes = new Set(items.map((x) => x.course.code))
  const incompatible = catalogueConflict(prog, [...selectedCodes])
  if (incompatible) errors.add(incompatible)
  for (const { course, section: s } of items) {
    const caption = course.code + ' ' + s.label
    const req = prog.courses.find((c) => c.code === course.code)
    const restriction = yearRestriction(req, term, profile.cohort)
    if (restriction) errors.add(course.code + ' · ' + restriction)
    if (
      req?.remarks?.some((v) =>
        /only|must|approval|no[t ]+allowed|prerequisite|pre-requisite|subject to|second year|full.time|compulsory/i.test(
          v,
        ),
      )
    )
      notes.add(course.code + ' 培养方案另有修读条件，请核对班次详情中的校方备注')
    if (s.credits && req?.credits && s.credits !== req.credits)
      notes.add(
        caption +
          ' 按本班 ' +
          s.credits +
          ' 学分统计，培养方案标为 ' +
          req.credits +
          ' 学分，请核对跨学期安排',
      )
    const result = assess(s, profile, prog)
    for (const b of result.blocked) errors.add(caption + ' · ' + b)
    for (const n of result.checks) notes.add(caption + ' · ' + n)
    if (!prog.courses.some((c) => c.code === course.code))
      notes.add(course.code + ' 未列入本届培养方案，计入学位前请向院系确认')
    if (s.web.toUpperCase() === 'N') notes.add(caption + ' 不支持网页注册，请咨询院系')
    if (s.available === 0) notes.add(caption + ' 快照显示已满，请核对候补安排')
    if (s.available == null) notes.add(caption + ' 余位未知')
    if (s.credits == null) notes.add(caption + ' 学分未知，本次未计入总学分')
    if (!s.meetings.length || s.meetings.some((m) => !isScheduled(m)))
      notes.add(caption + ' 有待定时段，暂时无法完整判断冲突')
    if (s.meetings.some((m) => isScheduled(m) && !m.from))
      notes.add(caption + ' 缺少教学日期，按整学期检查冲突')
    if (hasReq(course.prereq)) notes.add(course.code + ' 先修或建议先读条件需核对 · ' + course.prereq)
    if (hasReq(course.exclusive)) {
      const hit = course.exclusive
        .toUpperCase()
        .match(/[A-Z]{1,9}\d{3,5}[A-Z0-9]*/g)
        ?.filter((c) => c !== course.code && selectedCodes.has(c))
      if (hit?.length) errors.add(course.code + ' 与 ' + hit.join('、') + ' 有互斥课提示，请先核对')
      else notes.add(course.code + ' 互斥课程 · ' + course.exclusive)
    }
    const same = items.filter((item) => item.course.code === course.code)
    if (
      s.credits === 0 &&
      course.sections.some((s) => Number(s.credits) > 0) &&
      !same.some((x) => Number(x.section.credits) > 0)
    )
      notes.add(course.code + ' 已选零学分班，请核对是否需要配套主课')
    if (
      Number(s.credits) > 0 &&
      course.sections.some((s) => s.credits === 0) &&
      !same.some((x) => x.section.credits === 0)
    )
      notes.add(course.code + ' 设有零学分配套班，请核对是否需要一起选')
  }
  for (const [x, y] of conflicts(items))
    errors.add(
      x.course.code +
        ' ' +
        x.section.label +
        ' 和 ' +
        y.course.code +
        ' ' +
        y.section.label +
        ' 上课时间冲突',
    )
  return { notes: [...notes], errors: [...errors] }
}
export function mergeSchedule(base: Schedule, delta?: Schedule): Schedule {
  if (!delta) return base
  if (base.term !== delta.term) throw Error('不能合并不同学期的班次')
  const index = sectionMap(base)
  const byCode = new Map(base.courses.map((c) => [c.code, c]))
  for (const c of delta.courses) {
    const old = byCode.get(c.code)
    const sections = new Map(old?.sections.map((s) => [s.crn, s]))
    for (const s of c.sections) {
      const same = index.get(s.crn)
      if (same && same.course.code !== c.code)
        throw Error('CRN ' + s.crn + ' 已属于 ' + same.course.code + '，请核对学期和课号')
      sections.set(s.crn, withBase(s, sections.get(s.crn)))
    }
    byCode.set(c.code, {
      ...c,
      title: !c.title || c.title === c.code ? old?.title || c.code : c.title,
      unit: c.unit || old?.unit || '',
      prereq: c.prereq || old?.prereq || '',
      exclusive: c.exclusive || old?.exclusive || '',
      sections: [...sections.values()],
    })
  }
  return { ...base, courses: [...byCode.values()] }
}
export function emptySchedule(term: string): Schedule {
  return { schema: 'cityu.schedule/v1', term, courses: [] }
}
export const seats = (s: Section) =>
  (s.available == null ? '余位未知' : s.available === 0 ? '已满' : '余 ' + s.available) +
  (s.capacity === null ? '' : ' / ' + s.capacity)

export const colours = [
  '#276CE5',
  '#8054D4',
  '#0D9078',
  '#C06720',
  '#CD538C',
  '#237FA3',
  '#6771D6',
  '#9B6B29',
]
export function colourIndex(code: string) {
  const known: Record<string, number> = {
    IS6423: 0,
    IS5542: 4,
    IS6640: 1,
    IS6620: 2,
    MS6219: 3,
    IS6941: 4,
    IS5413: 6,
    IS5540: 4,
    MGT6310: 6,
    MKT6614: 7,
    EF5560: 7,
  }
  return known[code] ?? [...code].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 97, 0) % colours.length
}
