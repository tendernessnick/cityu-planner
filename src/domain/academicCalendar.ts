/** CityUHK ARRO Academic Calendar, checked 26 Dec 2026.
 * https://www.cityu.edu.hk/arro/impd/acad_cald.htm
 * Keep source meetings intact. Apply exceptions only to recurring series of 15+ days.
 * A one-off or compact course can deliberately meet during a university break.
 */
import type { Meeting } from './model'
export const calendarURL = 'https://www.cityu.edu.hk/arro/impd/acad_cald.htm'
export const terms: Record<string, { first: string; last: string; unnumbered: string[] }> = {
  '202609': { first: '2026-08-31', last: '2026-11-28', unnumbered: [] },
  '202702': { first: '2027-01-11', last: '2027-04-17', unnumbered: ['2027-02-08'] },
  '202706': { first: '2027-06-07', last: '2027-07-24', unnumbered: [] },
}
export const closures: Record<string, string> = {
  '2026-09-26': '中秋节翌日',
  '2026-10-01': '国庆日',
  '2026-10-03': '城大资讯日（校历非教学日）',
  '2026-10-19': '重阳节翌日',
  '2026-12-25': '圣诞节',
  '2026-12-26': '圣诞节后首个周日以外的工作日',
  '2027-01-01': '元旦',
  '2027-02-05': '春节假期',
  '2027-02-06': '春节假期',
  '2027-02-07': '春节假期',
  '2027-02-08': '春节假期',
  '2027-02-09': '春节假期',
  '2027-02-10': '春节假期',
  '2027-02-11': '春节假期',
  '2027-03-26': '耶稣受难日',
  '2027-03-27': '耶稣受难日翌日',
  '2027-03-29': '复活节星期一',
  '2027-04-05': '清明节',
  '2027-05-01': '劳动节',
  '2027-05-13': '佛诞',
  '2027-06-09': '端午节',
  '2027-07-01': '香港特别行政区成立纪念日',
}
export function skipsClosure(m: Meeting, date: string) {
  return Boolean(closures[date] && m.from && m.to && Date.parse(m.to) - Date.parse(m.from) >= 14 * 86400000)
}
export function teachingWeek(firstDay: string) {
  const term = Object.values(terms).find((t) => firstDay >= t.first && firstDay <= t.last)
  if (!term) return ''
  if (term.unnumbered.includes(firstDay)) return '假期至 02/11'
  const number =
    1 +
    Math.floor((Date.parse(firstDay) - Date.parse(term.first)) / 604800000) -
    term.unnumbered.filter((w) => w < firstDay).length
  return '第 ' + number + ' 周'
}
