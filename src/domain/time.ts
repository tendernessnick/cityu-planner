import { dayKeys, dayNames, type Meeting, type Item, type Section } from './model'
import { closures, skipsClosure, teachingWeek, terms } from './academicCalendar'
export const pad = (n: number) => String(n).padStart(2, '0')
export const minute = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
export const clock = (min: number) => pad(Math.floor(min / 60)) + ':' + pad(min % 60)
export function normalizeClock(s: string) {
  if (!s || /^(TBA|TBC|-|待定|N\/A)$/i.test(s)) return ''
  const m = s.trim().match(/^(\d{1,2}):?(\d{2})(?::00)?\s*(AM|PM)?$/i)
  if (!m || +m[2] > 59 || +m[1] > 23 || (m[3] && (+m[1] > 12 || +m[1] === 0)))
    throw Error('时间应为 09:00 或 19:00 等格式，收到 ' + s)
  return pad(m[3] ? (Number(m[1]) % 12) + (/PM/i.test(m[3]) ? 12 : 0) : Number(m[1])) + ':' + m[2]
}
export function parseDay(s: string): string {
  if (!s || /^(TBA|TBC|N\/A|待定|-)$/i.test(s)) return ''
  let val = s
    .toUpperCase()
    .trim()
    .replace(/MON(?:DAY)?|(?:星期|周)一/g, 'M')
    .replace(/TUE(?:S(?:DAY)?)?|(?:星期|周)二/g, 'T')
    .replace(/WED(?:NESDAY)?|(?:星期|周)三/g, 'W')
    .replace(/THU(?:R(?:S(?:DAY)?)?)?|TH|(?:星期|周)四/g, 'R')
    .replace(/FRI(?:DAY)?|(?:星期|周)五/g, 'F')
    .replace(/SAT(?:URDAY)?|(?:星期|周)六/g, 'S')
    .replace(/SUN(?:DAY)?|(?:星期|周)[日天]/g, 'U')
    .replace(/[,，、\/ &;.\s]+/g, '')
  if (!/^[MTWRFSU]+$/.test(val)) throw Error('无法识别星期 ' + s + '，请用 M T W R F S U 或中文星期')
  return [...dayKeys].filter((c) => val.includes(c)).join('')
}
export const dayText = (days: string) => [...days].map((c) => dayNames[dayKeys.indexOf(c)]).join('、')
export const meetingLabel = (m: Meeting) =>
  [m.days ? dayText(m.days) : '星期待定', m.start && m.end ? m.start + '–' + m.end : '时间待定'].join(' ')
export const isScheduled = (m: Meeting) => !!(m.days && m.start && m.end)
export const DAY = 86400000
export const dateStamp = (d: string) => Date.parse(d + 'T00:00:00Z')
export const dayISO = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const shiftDate = (d: string, count: number) => dayISO(dateStamp(d) + count * DAY)
export function normalizeDate(value: string) {
  const s = value.trim()
  if (!s || /^(TBA|TBC|N\/A|待定|-)$/i.test(s)) return ''
  let p = s.split(/[-/.]/)
  if (p.length !== 3 || p.some((x) => !/^\d+$/.test(x))) throw Error('日期格式无效 ' + s)
  if (p[0].length !== 4) p.reverse()
  const d = p[0] + '-' + pad(+p[1]) + '-' + pad(+p[2])
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(dateStamp(d)) || dayISO(dateStamp(d)) !== d)
    throw Error('日期无效 ' + s)
  return d
}
export function dateRange(s: string) {
  if (!s || /^(?:tba|tbc|待定|-)$/i.test(s)) return { from: '', to: '' }
  const parts = s.trim().split(/\s+(?:-|~|to|–|—|至)\s+|\s*[~–—至]\s*|(?<=\d{4})-(?=\d{1,2}\/)/i)
  if (parts.length > 2) throw Error('起止日期无法识别 ' + s)
  const from = normalizeDate(parts[0]),
    to = normalizeDate(parts[1] ?? parts[0])
  if (from > to) throw Error('开始日期晚于结束日期')
  return { from, to }
}
export const weekdayIndex = (date: string) => (new Date(dateStamp(date)).getUTCDay() + 6) % 7
export const monday = (date: string) => shiftDate(date, -weekdayIndex(date))
export const firstOnOrAfter = (date: string, day: string) =>
  shiftDate(date, (dayKeys.indexOf(day) - weekdayIndex(date) + 7) % 7)
export function calendarExceptions(m: Meeting, day: string) {
  return Object.keys(closures).filter(
    (date) =>
      date >= m.from && date <= m.to && dayKeys[weekdayIndex(date)] === day && skipsClosure(m, date),
  )
}
export function calendarNote(m: Meeting) {
  const affected = Object.keys(closures).filter(
    (date) => date >= m.from && date <= m.to && m.days.includes(dayKeys[weekdayIndex(date)]),
  )
  if (!affected.length) return ''
  const days = affected.map((d) => prettyDate(d)).join('、')
  return skipsClosure(m, affected[0])
    ? '校历假期 ' + days + ' 默认跳过，补课以院系通知为准。'
    : '短期班与校历假期 ' + days + ' 重合，按原表保留，请向院系核对。'
}
export function weekLabel(week: string) {
  const text = teachingWeek(week)
  const range = prettyDate(week) + '–' + prettyDate(shiftDate(week, 6))
  return text ? text + ' · ' + range : range
}
/** 只有日期交集里真实存在相同上课日才构成冲突。缺日期时按整个学期保守处理。 */
export function shareDay(a: Meeting, b: Meeting) {
  const start = [a.from, b.from].sort().at(-1) || ''
  const end = [a.to, b.to].filter(Boolean).sort()[0] || ''
  if (start && end && start > end) return false
  return [...a.days].some((day) => {
    if (!b.days.includes(day)) return false
    if (!start || !end) return true
    let date = firstOnOrAfter(start, day)
    while (date <= end) {
      if (!skipsClosure(a, date) && !skipsClosure(b, date)) return true
      date = shiftDate(date, 7)
    }
    return false
  })
}
export function happens(m: Meeting, day: string, week: string) {
  if (!m.days.includes(day)) return false
  if (!week) return true
  const date = shiftDate(week, dayKeys.indexOf(day))
  return (!m.from || date >= m.from) && (!m.to || date <= m.to) && !skipsClosure(m, date)
}
export function overlap(a: Meeting, b: Meeting) {
  return isScheduled(a) && isScheduled(b) && a.start < b.end && b.start < a.end && shareDay(a, b)
}
export const clash = (a: Section, b: Section) =>
  a.crn !== b.crn && a.meetings.some((m) => b.meetings.some((n) => overlap(m, n)))
export function conflicts(items: Item[]) {
  return items.flatMap((a, i) =>
    items
      .slice(i + 1)
      .filter((b) => clash(a.section, b.section))
      .map((b) => [a, b] as [Item, Item]),
  )
}
export function getWeeks(sections: Section[], term: string) {
  const termStart =
    term.slice(0, 4) + '-' + ({ '09': '08', '02': '01', '06': '06' }[term.slice(-2)] ?? '01') + '-01'
  const dates = sections
    .flatMap((s) => s.meetings.filter(isScheduled))
    .flatMap((m) => [m.from, m.to])
    .filter((d) => d && Math.abs(dateStamp(d) - dateStamp(termStart)) < 230 * DAY)
    .sort()
  if (!dates.length) return []
  const calendar = terms[term]
  if (calendar) {
    dates.push(calendar.first, calendar.last)
    dates.sort()
  }
  const first = monday(dates[0]),
    last = monday(dates.at(-1)!)
  return Array.from(
    { length: Math.min(52, 1 + (dateStamp(last) - dateStamp(first)) / (7 * DAY)) },
    (_, i) => shiftDate(first, i * 7),
  )
}
export const prettyDate = (iso: string) => iso.slice(5, 10).replace('-', '/')
export function hkNow() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')
}
export function parseAsOf(s: string): string {
  if (!s) return ''
  const english = s.match(
    /(?:As of\s+)?([a-z]+)\s+(\d{1,2}),?\s+(20\d{2})\s+(\d{1,2}:\d{2})(?:\s*(AM|PM))?/i,
  )
  if (english) {
    const [, month, day, year, time, ap] = english
    const i = 'jan feb mar apr may jun jul aug sep oct nov dec'
      .split(' ')
      .indexOf(month.slice(0, 3).toLowerCase())
    if (i < 0) throw Error('无法识别数据日期')
    return (
      normalizeDate(year + '-' + pad(i + 1) + '-' + pad(+day)) +
      ' ' +
      normalizeClock(time + (+time.split(':')[0] <= 12 && ap ? ap : ''))
    )
  }
  const local = s
    .trim()
    .match(
      /^(\d{4}[-/]\d\d?[-/]\d\d?|\d\d?\/\d\d?\/\d{4})(?:[ T](\d\d?:\d{2})(?::\d{2})?)?(?:\s*(?:HKT|香港时间|\+08:00))?$/,
    )
  if (!local) throw Error('请按 2026-12-26 14:30 填写快照时间')
  return normalizeDate(local[1]) + (local[2] ? ' ' + normalizeClock(local[2]) : '')
}
