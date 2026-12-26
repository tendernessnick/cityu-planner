import type { Course, Section, Meeting } from './model'
import { normalizeClock, normalizeDate, parseAsOf, parseDay, dateRange } from './time'
export const coursePattern = /^[A-Z]{1,9}\d{3,5}[A-Z0-9]{0,4}$/
export const validTerm = (value: string) => /^20\d{2}(09|02|06)$/.test(value)
export const normalizeCode = (s: string) => s.replace(/\s+/g, '').toUpperCase()
export function numberField(v: unknown, name: string, decimal = false): number | null {
  const value = String(v ?? '').trim()
  if (!value || /^(?:N\/A|NA|TBA|TBC|--?|未知|待定|不详)$/i.test(value)) return null
  if (/^(?:full|已满|满额)$/i.test(value) && name === '余位') return 0
  if (
    !(decimal ? /^(?:\d+|\d*\.\d{1,2})$/ : /^\d+$/).test(value) ||
    Number(value) > (decimal ? 300 : 100000)
  )
    throw Error(name + '无效 ' + value)
  return Number(value)
}
export function checkSection(s: Section) {
  if (!/^\d{4,6}$/.test(s.crn)) throw Error('CRN 应为 4 至 6 位数字，收到 ' + (s.crn || '空值'))
  if (!s.label || s.label.length > 36) throw Error('请填写班别 Section')
  if (s.capacity != null && s.available != null && s.available > s.capacity)
    throw Error('CRN ' + s.crn + ' 的余位超过容量，请核对列名')
  if (s.meetings.length > 300) throw Error('同一班次的时段数量异常')
  return s
}
export function cleanMeeting(m: Meeting): Meeting {
  const days = parseDay(m.days),
    start = normalizeClock(m.start),
    end = normalizeClock(m.end),
    from = normalizeDate(m.from),
    to = normalizeDate(m.to)
  if (!!start !== !!end || (start && end <= start)) throw Error('上课起止时间不完整或先后顺序错误')
  if (!!from !== !!to || (from && from > to)) throw Error('上课起止日期不完整或先后顺序错误')
  return { days, start, end, from, to, room: m.room.trim(), instructor: m.instructor.trim() }
}
export function appendMeeting(s: Section, m: Meeting) {
  const same = s.meetings.find(
    (x) =>
      x.days === m.days && x.start === m.start && x.end === m.end && x.from === m.from && x.to === m.to,
  )
  if (!same) {
    s.meetings.push(m)
    return
  }
  for (const k of ['room', 'instructor'] as const)
    if (m[k] && !same[k].split(' / ').includes(m[k])) same[k] = [same[k], m[k]].filter(Boolean).join(' / ')
}
/** Personal imports may refresh only seats. Preserve established class components when no timetable columns were supplied. */
export function withBase(incoming: Section, existing?: Section) {
  if (!existing) return incoming
  const s = {
    ...incoming,
    credits: incoming.credits ?? existing.credits,
    level: incoming.level || existing.level,
    campus: incoming.campus || existing.campus,
    web: incoming.web || existing.web,
    medium: incoming.medium || existing.medium,
    waitlist: incoming.waitlist || existing.waitlist,
    notes: incoming.notes.length ? incoming.notes : existing.notes,
    capacity: incoming.capacity ?? existing.capacity,
  }
  if (
    s.meetings.every((m) => !m.start && !m.days && !m.from && !m.room && !m.instructor) &&
    incoming.source === 'import' &&
    incoming.seatsOnly
  ) {
    s.meetings = existing.meetings
  }
  return checkSection(s)
}
export type RawDetail = {
  course: string
  title: string
  rows: string[][]
  asOf?: string
  prereq?: string
  exclusive?: string
}
export function parseAimsTable(data: RawDetail, unit = '', source?: Section['source']): Course {
  const code = normalizeCode(data.course)
  if (!coursePattern.test(code)) throw Error('无法识别课号 ' + code)
  const course: Course = {
    code,
    title: data.title.trim() || code,
    prereq: data.prereq || '',
    exclusive: data.exclusive || '',
    unit,
    sections: [],
  }
  let current: Section | undefined
  for (const raw of data.rows) {
    const r = raw.map((v) => v.replace(/^[：:]\s*/, '').trim())
    if (/^CRN$/i.test(r[0]) || r.every((x) => !x)) continue
    if (r.length === 2 && !r[0] && current) {
      if (!current.notes.includes(r[1])) current.notes.push(r[1])
      continue
    }
    if (r.length !== 16) throw Error(code + ' 的明细应有 16 列，发现 ' + r.length + ' 列')
    if (r[0]) {
      if (course.sections.some((s) => s.crn === r[0])) throw Error('CRN 重复 ' + r[0])
      current = checkSection({
        crn: r[0],
        label: r[1],
        credits: numberField(r[2], '学分', true),
        campus: r[3],
        web: r[4],
        level: r[5],
        available: numberField(r[6], '余位'),
        capacity: numberField(r[7], '容量'),
        waitlist: r[8],
        medium: r[15],
        notes: [],
        meetings: [],
        asOf: parseAsOf(data.asOf ?? ''),
        source,
      })
      course.sections.push(current)
    }
    if (!current) throw Error('明细续行之前缺少 CRN')
    // Some AIMS rows repeat only the language. They do not announce a second TBA meeting.
    if (!r[0] && r.slice(0, 15).every((v) => !v) && r[15] === current.medium) continue
    const [start = '', end = ''] = r[11].split(/\s*[-–—~至]\s*/)
    appendMeeting(
      current,
      cleanMeeting({
        ...dateRange(r[9]),
        days: r[10],
        start,
        end,
        room: [r[12], r[13]].filter(Boolean).join(' '),
        instructor: r[14],
      }),
    )
  }
  if (!course.sections.length) throw Error(code + ' 未找到可用班次，请进入带 CRN 的课程详情页')
  return course
}
