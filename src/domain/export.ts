import type { Plan } from './model'
import { dayNames, termFull, termYear, yearString } from './model'
import { arrange } from './layout'
import { colourIndex, colours, totals } from './planner'
import {
  clock,
  firstOnOrAfter,
  meetingLabel,
  shiftDate,
  isScheduled,
  calendarExceptions,
  calendarNote,
} from './time'

const safe = (s: string) => s.replace(/[\\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 85)
export function download(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = href
  a.download = safe(name)
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 30000)
}
export function csvCell(value: unknown) {
  let s = String(value ?? '')
  if (/^\s*[=+\-@\t\r]/.test(s)) s = "'" + s
  return '"' + s.replace(/"/g, '""') + '"'
}
export const toCSV = (rows: unknown[][]) =>
  '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
export const csvHeader = [
  'Term',
  'Course Code',
  'Course Title',
  'CRN',
  'Section',
  'Credit',
  'Day',
  'Time',
  'Start Date',
  'End Date',
  'Room',
  'Instructor',
  'Capacity',
  'Available',
  'WEB',
  'Level',
  'Restrictions / Notes',
  'As Of',
  'Campus',
  'Waitlist Available',
  'Medium of Instruction',
]
export function rowsForPlan(p: Plan) {
  return [
    csvHeader,
    ...p.items.flatMap(({ course: c, section: s }) =>
      s.meetings.map((m) => [
        p.term,
        c.code,
        c.title,
        s.crn,
        s.label,
        s.credits,
        m.days,
        m.start ? m.start + ' - ' + m.end : '',
        m.from,
        m.to,
        m.room,
        m.instructor,
        s.capacity,
        s.available,
        s.web,
        s.level,
        s.notes.join('; '),
        s.asOf,
        s.campus,
        s.waitlist,
        s.medium,
      ]),
    ),
  ]
}
export function saveCSV(p: Plan) {
  download(
    new Blob([toCSV(rowsForPlan(p))], { type: 'text/csv;charset=utf-8' }),
    p.profile.programme.replace('/', '_') + '-' + p.term + '-班次.csv',
  )
}
const escaped = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/[\r\n]+/g, '\\n')
    .replace(/[,;]/g, (c) => '\\' + c)
const utc = (date: string, time: string) =>
  new Date(date + 'T' + time + ':00+08:00').toISOString().replace(/[-:]/g, '').replace('.000', '')
const fold = (line: string) => {
  const encoder = new TextEncoder()
  let len = 0,
    s = ''
  for (const char of line) {
    const n = encoder.encode(char).length
    if (len + n > 75) {
      s += '\r\n '
      len = 1
    }
    s += char
    len += n
  }
  return s
}
export function toCalendar(p: Plan) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CityU Planner//Course simulation//ZH',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + escaped(p.name),
    'X-WR-TIMEZONE:Asia/Hong_Kong',
  ]
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
  let count = 0,
    omitted = 0
  for (const { course: c, section: s } of p.items)
    for (const [n, m] of s.meetings.entries()) {
      if (!isScheduled(m) || !m.from || !m.to) {
        omitted++
        continue
      }
      for (const day of m.days) {
        const excluded = calendarExceptions(m, day)
        let date = firstOnOrAfter(m.from, day)
        while (excluded.includes(date)) date = shiftDate(date, 7)
        if (date > m.to) {
          omitted++
          continue
        }
        const id = [p.term, s.crn, n, day, m.from, m.start.replace(':', '')].join('-')
        const dow = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][
          new Date(date + 'T' + m.start + ':00+08:00').getUTCDay()
        ]
        lines.push(
          'BEGIN:VEVENT',
          'UID:' + id + '@cityu-planner.local',
          'DTSTAMP:' + stamp,
          'DTSTART:' + utc(date, m.start),
          'DTEND:' + utc(date, m.end),
        )
        if (shiftDate(date, 7) <= m.to) {
          lines.push('RRULE:FREQ=WEEKLY;BYDAY=' + dow + ';UNTIL=' + utc(m.to, '23:59'))
          const skip = excluded.filter((d) => d > date).map((d) => utc(d, m.start))
          if (skip.length) lines.push('EXDATE:' + skip.join(','))
        }
        lines.push(
          'SUMMARY:' + escaped(c.code + ' ' + c.title + ' (' + s.label + ')'),
          'LOCATION:' + escaped(m.room),
          'DESCRIPTION:' +
            escaped(
              '模拟课表 · CRN ' +
                s.crn +
                ' · ' +
                m.instructor +
                '。' +
                calendarNote(m) +
                '正式安排请核对 AIMS。',
            ),
          'END:VEVENT',
        )
        count++
      }
    }
  lines.push('END:VCALENDAR')
  return { content: lines.map(fold).join('\r\n') + '\r\n', count, omitted }
}
export function saveCalendar(plan: Plan) {
  const { content, count, omitted } = toCalendar(plan)
  if (!count) throw Error('没有可导出的完整日期与时段。')
  download(
    new Blob([content], { type: 'text/calendar;charset=utf-8' }),
    plan.profile.programme + '-' + plan.term + '.ics',
  )
  return (
    '已生成 ' +
    count +
    ' 组日历安排。' +
    (omitted ? omitted + ' 个时段因星期、时间或日期不完整而跳过。' : '')
  )
}
function buildImage(plan: Plan, small = false) {
  const { items } = plan
  const width = 1560,
    cols = 7,
    margin = 60,
    x0 = 147,
    gridY = 229,
    hourH = 88
  const blocks = arrange(items, '')
  const first = Math.min(9, ...blocks.map((b) => Math.floor(b.start / 60)))
  const end = Math.max(22, ...blocks.map((b) => Math.ceil(b.end / 60)))
  const bottom = gridY + (end - first) * hourH
  const rows = items.flatMap((i) => i.section.meetings.map((m) => ({ i, m })))
  const height = bottom + 192 + rows.length * 58
  if (height > 13000) throw Error('此方案时段过多，建议改用 CSV 或打印保存。')
  const c = document.createElement('canvas')
  const scale = small ? 1 : height < 5000 ? 1.6 : 1
  c.width = Math.ceil(width * scale)
  c.height = Math.ceil(height * scale)
  const ctx = c.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'
  const text = (
    v: string,
    x: number,
    y: number,
    size: number,
    color: string,
    bold = false,
    limit = width,
  ) => {
    ctx.font = (bold ? '650 ' : '450 ') + size + 'px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillStyle = color
    let out = v
    if (ctx.measureText(out).width > limit) {
      while (out.length && ctx.measureText(out + '…').width > limit) out = out.slice(0, -1)
      out = out + '…'
    }
    ctx.fillText(out, x, y)
  }
  const line = (x: number, y: number, u: number, v: number) => {
    ctx.strokeStyle = '#d8e4ef'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.stroke()
  }
  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, '#E6F5FF')
  bg.addColorStop(0.4, '#F8FCFF')
  bg.addColorStop(1, '#EFF5FF')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)
  text(plan.name, margin, 69, 43, '#142A4A', true, 1100)
  text('CityU Planner', width - 283, 70, 33, '#1477F1', true)
  text(
    [
      plan.profile.registration,
      termFull(plan.term),
      totals(items).courses + ' 门课',
      totals(items).credits + ' 学分',
      '香港时间',
    ].join('    ·    '),
    margin,
    126,
    23,
    '#4F6785',
  )
  const colW = (width - margin - x0) / cols
  for (let i = 0; i < cols; i++) {
    text(dayNames[i], x0 + i * colW + colW / 2 - 26, 193, 24, '#203958', true)
    line(x0 + i * colW, gridY, x0 + i * colW, bottom)
  }
  for (let i = first; i <= end; i++) {
    let y = gridY + (i - first) * hourH
    line(x0, y, width - margin, y)
    text(clock(i * 60), margin, y, 20, '#49647E')
  }
  for (const b of blocks) {
    const color = colours[colourIndex(b.item.course.code)]
    const x = x0 + colW * b.day + (colW * b.column) / b.columns + 5,
      y = gridY + hourH * (b.start / 60 - first) + 4
    const w = colW / b.columns - 10,
      h = ((b.end - b.start) * hourH) / 60 - 6
    if (w < 12 || h < 10) continue
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 13)
    ctx.clip()
    ctx.fillStyle = color + '26'
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = color
    ctx.fillRect(x, y, 6, h)
    text(b.item.course.code, x + 15, y + 24, 24, color, true, w - 20)
    text(b.item.section.label, x + 15, y + 55, 20, color, true, w - 20)
    text(clock(b.start) + '–' + clock(b.end), x + 15, y + 90, 20, '#213855', false, w - 20)
    text(b.meetings[0].room || '地点待定', x + 15, y + 123, 18, '#324967', false, w - 20)
    ctx.restore()
  }
  text('班次明细', margin, bottom + 65, 25, '#142A4A', true)
  rows.forEach(({ i, m }, n) => {
    const y = bottom + 119 + n * 58
    text(
      i.course.code + ' ' + i.section.label,
      margin,
      y,
      21,
      colours[colourIndex(i.course.code)],
      true,
      203,
    )
    text('CRN ' + i.section.crn, 284, y, 19, '#3B5474')
    text(meetingLabel(m), 451, y, 19, '#304966', false, 330)
    text(m.from ? m.from + ' 至 ' + m.to : '日期待定', 794, y, 19, '#304966')
    text([m.room, m.instructor].filter(Boolean).join(' · '), 1075, y, 19, '#304966', false, 415)
  })
  text('仅供模拟选课，正式注册、时间及教室以学校 AIMS 为准。', margin, height - 40, 18, '#506989')
  return c
}
export async function saveImage(plan: Plan) {
  const c = buildImage(plan)
  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'))
  if (!blob) throw Error('浏览器无法生成图片，建议改用打印。')
  download(blob, plan.profile.registration + '-' + plan.term + '-课表.png')
}
const yearBase = (plans: Plan[]) =>
  plans[0].profile.registration + '-' + yearString(termYear(plans[0].term)).replace('/', '-') + '-学年'
export function saveAnnualCSV(plans: Plan[]) {
  const text = toCSV([csvHeader, ...plans.flatMap((p) => rowsForPlan(p).slice(1))])
  download(new Blob([text], { type: 'text/csv;charset=utf-8' }), yearBase(plans) + '.csv')
}
export function saveAnnualCalendar(plans: Plan[]) {
  const parts = plans.map(toCalendar)
  const count = parts.reduce((n, p) => n + p.count, 0),
    omitted = parts.reduce((n, p) => n + p.omitted, 0)
  if (!count) throw Error('本学年没有日期和时间完整的班次。')
  const events = parts.flatMap((p) => p.content.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) ?? [])
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CityU Planner//Year//ZH',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + escaped(yearBase(plans)),
    'X-WR-TIMEZONE:Asia/Hong_Kong',
    ...events,
    'END:VCALENDAR',
  ]
  download(
    new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' }),
    yearBase(plans) + '.ics',
  )
  return (
    '已生成 ' + count + ' 组日历安排。' + (omitted ? omitted + ' 个时段缺少可用的日期或时间，已跳过。' : '')
  )
}
export async function saveAnnual(plans: Plan[]) {
  const canvases = plans.map((plan) => buildImage(plan, true))
  const h = canvases.reduce((n, c) => n + c.height, 0)
  if (h > 15500) throw Error('学年内容较长，请分学期导出或使用明细表。')
  const canvas = document.createElement('canvas')
  canvas.width = 1560
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  let y = 0
  for (const c of canvases) {
    ctx.drawImage(c, 0, y)
    y += c.height
    c.width = 1
    c.height = 1
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw Error('浏览器无法生成长图，建议分学期导出。')
  download(blob, yearBase(plans) + '-课表.png')
}
