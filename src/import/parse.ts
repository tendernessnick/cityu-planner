import Papa from 'papaparse'
import type { Course, Section, Schedule, Meeting, Programme, ImportPackage } from '../domain/model'
import {
  parseAimsTable,
  numberField,
  normalizeCode,
  cleanMeeting,
  appendMeeting,
  checkSection,
  coursePattern,
  validTerm,
} from '../domain/section'
import { dateRange, parseAsOf } from '../domain/time'
import { emptySchedule } from '../domain/planner'
import { csvHeader, toCSV } from '../domain/export'
export const MAX_BYTES = 8 * 1024 * 1024
const str = (x: unknown, max = 900) => {
  if (x == null) return ''
  if (typeof x !== 'number' && typeof x !== 'string') throw Error('单元格应为文字或数字')
  const s = String(x).trim()
  if (s.length > max) throw Error('单元格内容过长，请只保留课程信息。')
  return s
}
const norm = (s: string) => s.toLowerCase().replace(/[\s/._()（）:\-]/g, '')
const headers: Record<string, string[]> = {
  term: ['Term', 'Term Code', '学期', '学期代码'],
  code: ['Course Code', 'Code', 'CourseCode', '课号', '课程代码', '课程编号'],
  title: ['Course Title', 'Title', '课程名', '课程名称', '课程英文名'],
  crn: ['CRN', '班次编号'],
  label: ['Section', 'Section Code', '班别', '班号', '班次', 'label'],
  credits: ['Credit', 'Credits', 'Credit Units', 'CU', '学分'],
  day: ['Day', 'Days', '星期', '上课日', '上课星期'],
  time: ['Time', '时间', '上课时间', '上课时段', '时段'],
  start: ['Start Time', 'Start', '开始时间', '上课开始时间'],
  end: ['End Time', 'End', '结束时间', '下课时间'],
  date: ['Date', 'Meeting Date', '日期范围', '上课日期'],
  from: ['Start Date', 'From', '开始日期'],
  to: ['End Date', 'To', '结束日期'],
  room: ['Room', 'Location', '教室', '地点'],
  building: ['Building', 'Bldg', '楼宇'],
  instructor: ['Instructor', 'Teacher', '教师', '老师', '授课教师'],
  capacity: ['Capacity', 'Cap', '容量', '可选人数', '总人数', '人数上限'],
  available: ['Available', 'Avail', '余位', '空位', '剩余名额', '空位数量'],
  notes: ['Restrictions / Notes', 'Notes', 'Restrictions', '专业限制', '备注', '选课限制'],
  programmes: ['Programmes', 'Programme', '专业代码'],
  level: ['Level', '层级'],
  web: ['Web', '网选', '网选状态'],
  asOf: ['As Of', '更新日期', '快照时间', '更新时间'],
  campus: ['Campus', '校区'],
  medium: ['Medium of Instruction', 'Medium', '授课语言'],
  waitlist: ['Waitlist Available', 'Waitlist', 'Waitlist Avail', '候补'],
  unit: ['Offering Academic Unit', 'Department', 'Unit', '院系'],
  prereq: ['Prerequisites / Precursors', 'Prereq', '先修课'],
  exclusive: ['Exclusive Course', 'Exclusive', '互斥课'],
}
function rowObjects(matrix: string[][]) {
  const ix = matrix.findIndex((r) => r.some((c) => norm(c) === 'crn' || norm(c) === '班次编号'))
  if (ix < 0) {
    if (matrix.some((r) => r.some((s) => s.includes('Subject'))))
      throw Error('这是课程总表，缺少班次和上课时间。请点击具体课号，复制有 CRN 的详情页。')
    throw Error('没有找到 CRN 列。请保留第一行表头，或复制 AIMS 课程详情整页。')
  }
  const header = matrix[ix].map(norm),
    mapping: Record<string, number> = {}
  for (const [key, aliases] of Object.entries(headers)) {
    const index = header.findIndex((h) => aliases.some((a) => norm(a) === h))
    if (index >= 0) mapping[key] = index
  }
  if (mapping.code == null || mapping.label == null)
    throw Error('表头需要 Course Code、CRN 和 Section 三列。')
  return matrix
    .slice(ix + 1)
    .map((row, i) => ({
      data: Object.fromEntries(Object.entries(mapping).map(([name, index]) => [name, str(row[index])])),
      line: i + ix + 2,
    }))
    .filter((row) => Object.values(row.data).some(Boolean))
}
type Raw = Record<string, string>
export function parseRows(matrix: string[][], term: string): Schedule {
  const out = emptySchedule(term)
  const courses = new Map<string, Course>(),
    seen = new Map<string, { s: Section; code: string }>()
  const rows = rowObjects(matrix)
  if (rows.length > 10000) throw Error('请分批导入，每批最多 10000 行。')
  let prev: Raw | undefined
  for (const { data: v, line } of rows) {
    try {
      if (!v.crn && prev && !v.code && !v.label && (v.time || v.day || v.notes || v.start))
        Object.assign(v, { code: prev.code, crn: prev.crn, label: prev.label })
      if (v.term && v.term !== term) throw Error('学期为 ' + v.term + '，请先切换到相应学期')
      const code = normalizeCode(v.code || '')
      if (!coursePattern.test(code)) throw Error('无法识别课号 ' + code)
      const c = courses.get(code) ?? {
        code,
        title: v.title || code,
        unit: v.unit || '',
        prereq: v.prereq || '',
        exclusive: v.exclusive || '',
        sections: [],
      }
      if (c.title !== code && v.title && c.title !== v.title) throw Error(code + ' 的课程名不一致')
      const entry = seen.get(v.crn)
      const s =
        entry?.s ??
        checkSection({
          crn: v.crn,
          label: v.label,
          credits: numberField(v.credits, '学分', true),
          campus: v.campus || '',
          web: (v.web || '').toUpperCase(),
          level: (v.level || '').toUpperCase(),
          available: numberField(v.available, '余位'),
          capacity: numberField(v.capacity, '容量'),
          waitlist: v.waitlist || '',
          medium: v.medium || '',
          notes: [],
          meetings: [],
          asOf: parseAsOf(v.asOf || ''),
          source: 'import',
        })
      if (entry) {
        if (entry.code !== code || s.label !== v.label) throw Error('同一 CRN 对应了不同的课号或班别')
        for (const [key, name] of [
          ['capacity', '容量'],
          ['available', '余位'],
          ['credits', '学分'],
        ] as const) {
          if (v[key] && s[key] !== numberField(v[key], name, key === 'credits'))
            throw Error('同一 CRN 的' + name + '不一致')
        }
        if (v.asOf && s.asOf !== parseAsOf(v.asOf)) throw Error('同一 CRN 的快照时间不同，请只保留最新版本')
      } else {
        if (
          !('time' in v || 'day' in v || 'start' in v || 'end' in v) &&
          ('available' in v || 'capacity' in v)
        )
          s.seatsOnly = true
        seen.set(v.crn, { s, code })
        c.sections.push(s)
        courses.set(code, c)
      }
      const notes = (v.notes || '')
        .split(/[；;\n]/)
        .map((x) => x.trim())
        .filter(Boolean)
      if (v.programmes) notes.push('only for Programme: ' + v.programmes)
      s.notes = [...new Set([...s.notes, ...notes])]
      if (!v.time && !v.start && !v.end && !v.day && entry && notes.length) continue
      const interval = /^(?:TBA|TBC|待定|N\/A|-)$/i.test(v.time || '') ? '' : v.time
      const parts = interval ? interval.split(/\s*[-–—至~]\s*/) : [v.start || '', v.end || '']
      if (parts.length !== 2) throw Error('时间范围请填写为 09:00 - 11:50')
      const dates = v.date ? dateRange(v.date) : { from: v.from || '', to: v.to || '' }
      const m = cleanMeeting({
        days: v.day || '',
        start: parts[0],
        end: parts[1],
        ...dates,
        room: [v.building, v.room].filter(Boolean).join(' '),
        instructor: v.instructor || '',
      })
      appendMeeting(s, m)
      prev = v
    } catch (e) {
      throw Error('第 ' + line + ' 行 · ' + (e as Error).message)
    }
  }
  out.courses = [...courses.values()]
  return ensureContent(out)
}
export function ensureContent<T extends Schedule>(s: T): T {
  if (!validTerm(s.term) || !s.courses.some((c) => c.sections.length)) throw Error('没有可导入的有效班次。')
  const crns = new Set<string>()
  for (const c of s.courses)
    for (const sec of c.sections) {
      checkSection(sec)
      if (crns.has(sec.crn)) throw Error('同一学期 CRN 重复 ' + sec.crn)
      crns.add(sec.crn)
      for (const m of sec.meetings)
        if (m.from) {
          const year = +s.term.slice(0, 4)
          const month = +s.term.slice(-2)
          const d = new Date(m.from + 'T00:00:00Z')
          const delta = (d.getUTCFullYear() - year) * 12 + d.getUTCMonth() + 1 - month
          if (delta < -2 || delta > 5)
            throw Error('CRN ' + sec.crn + ' 的教学日期与所选学期不符，请核对学期。')
        }
    }
  return s
}
function aimsBlocks(text: string, term: string): Schedule {
  const termHeading = [
    ...text.matchAll(/Courses Offered in (?:(Semester [AB])\s+(\d{4})\/\d{2}|Summer\s+(\d{4}))/gi),
  ]
  for (const m of termHeading) {
    const code = m[3] ? m[3] + '06' : m[1].toUpperCase().endsWith('A') ? m[2] + '09' : +m[2] + 1 + '02'
    if (code !== term) throw Error('复制内容属于 ' + code + '，请先切换学期。')
  }
  const out = emptySchedule(term)
  const coursePattern = /^\s*Course\s*[:：]\s*([A-Z]+\d{3,5}\w*)\s+([^\[\n]+)/gim
  const headers = [...text.matchAll(coursePattern)]
  if (!headers.length) throw Error('请复制含 Course、课号和 CRN 表头的完整详情页。')
  for (const [i, header] of headers.entries()) {
    const block = text.slice(header.index!, headers[i + 1]?.index ?? text.length)
    const table = block.search(/(?:^|\n)\s*CRN\s+Section\s+Credit/i)
    if (table < 0) throw Error(header[1] + ' 没有 CRN 明细，请在 AIMS 点进具体课程。')
    const asOf =
      block.match(/As of [^\n]+/i)?.[0] ||
      text
        .slice(0, header.index)
        .match(/As of [^\n]+/gi)
        ?.at(-1) ||
      ''
    const lines = block
      .slice(table)
      .split(/\n\s*As of |\nDisclaimer:/i)[0]
      .split('\n')
    const rows: string[][] = []
    let buffer: string[] = []
    const flush = () => {
      if (buffer.length) {
        if (buffer.length < 16)
          throw Error(header[1] + ' 的班次 ' + buffer[0] + ' 缺少列，建议从 AIMS 复制整页或改用模板。')
        rows.push(buffer.slice(0, 16))
        buffer = []
      }
    }
    for (const line of lines) {
      if (!line.trim()) continue
      const cells = line.split('\t')
      if (/^\s*\d{4,6}\s*\t/.test(line) || /^\t{9}/.test(line)) {
        flush()
        buffer = cells
      } else if (/^(?:only|not) for /i.test(line.trim())) {
        flush()
        rows.push(['', line.trim()])
      } else if (buffer.length && buffer.length < 16 && line.startsWith('\t')) {
        buffer.push(...cells.slice(1))
      } else if (buffer.length && buffer.length < 16) {
        buffer[buffer.length - 1] += ' ' + (cells[0] || '').trim()
        buffer.push(...cells.slice(1))
      }
    }
    flush()
    if (!rows.length) throw Error('未识别到带制表符的明细行。请在电脑上复制整页，或使用 CSV 模板。')
    const prereq = block.match(/prior to adding a course\.\):\s*([^\n]+)/i)?.[1]?.trim()
    const exclusive = block.match(/for an exclusive course\.\):\s*([^\n]+)/i)?.[1]?.trim()
    out.courses.push(
      parseAimsTable(
        { course: header[1], title: header[2], rows, asOf, prereq, exclusive },
        block.match(/Offering Academic Unit:\s*([^\n]+)/i)?.[1]?.trim(),
        'import',
      ),
    )
  }
  return ensureContent(out)
}
type Obj = Record<string, unknown>
function object(v: unknown): Obj {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('JSON 结构不正确，请核对导入格式。')
  return v as Obj
}
function array(v: unknown, max = 10000): unknown[] {
  if (!Array.isArray(v) || v.length > max) throw Error('JSON 列表缺失或规模过大')
  return v
}
function parseJSON(v: unknown, term: string, prog: Programme): ImportPackage {
  if (Array.isArray(v) && v.length) {
    const keys = Object.keys(object(v[0]))
    return parseRows([keys, ...v.map((r) => keys.map((k) => str(object(r)[k])))], term)
  }
  const data = object(v)
  if (data.schema !== 'cityu.schedule/v1')
    throw Error('未知 JSON 格式，请使用专业课表包或标准列名的行数组。')
  if (str(data.term) !== term) throw Error('课表学期为 ' + str(data.term) + '，请先切换至相应学期。')
  const result: ImportPackage = emptySchedule(term)
  if (data.programme) {
    const raw = object(data.programme)
    if (raw.id !== prog.id || Number(raw.cohort) !== prog.cohort)
      throw Error('专业包与当前专业或入学年不匹配，请先切换专业。')
    const courses = array(raw.courses, 1500).map((entry) => {
      const r = object(entry),
        code = normalizeCode(str(r.code))
      if (!coursePattern.test(code)) throw Error('培养方案中的课号不正确')
      const kind = str(r.kind)
      return {
        code,
        title: str(r.title),
        credits: numberField(r.credits, '学分', true),
        kind: kind === '核心' || kind === '选修' ? (kind as '核心' | '选修') : ('专业课' as const),
        groups: array(r.groups ?? [], 150).map((g) => str(g)),
        ...(r.remarks ? { remarks: array(r.remarks, 150).map((g) => str(g)) } : {}),
      }
    })
    if (courses.length)
      result.programme = { ...prog, courses, credits: str(raw.credits), catalogue: str(raw.catalogue) }
  }
  const codes = new Set<string>()
  for (const item of array(data.courses)) {
    const c = object(item),
      code = normalizeCode(str(c.code))
    if (!coursePattern.test(code) || codes.has(code)) throw Error('课程号重复或格式错误 ' + code)
    codes.add(code)
    const sections: Section[] = array(c.sections).map((obj) => {
      const s = object(obj)
      const meetings: Meeting[] = array(s.meetings, 300).map((obj) => {
        const m = object(obj)
        return cleanMeeting({
          days: str(m.days),
          start: str(m.start),
          end: str(m.end),
          from: str(m.from),
          to: str(m.to),
          room: str(m.room),
          instructor: str(m.instructor),
        })
      })
      if (!meetings.length)
        meetings.push({ days: '', start: '', end: '', from: '', to: '', room: '', instructor: '' })
      return checkSection({
        crn: str(s.crn),
        label: str(s.label),
        credits: numberField(s.credits, '学分', true),
        level: str(s.level).toUpperCase(),
        web: str(s.web).toUpperCase(),
        campus: str(s.campus),
        medium: str(s.medium),
        waitlist: str(s.waitlist),
        capacity: numberField(s.capacity, '容量'),
        available: numberField(s.available, '余位'),
        notes: array(s.notes ?? [], 120).map((x) => str(x)),
        asOf: parseAsOf(str(s.asOf)),
        source: 'import',
        meetings,
      })
    })
    if (sections.length)
      result.courses.push({
        code,
        title: str(c.title) || code,
        unit: str(c.unit),
        prereq: str(c.prereq),
        exclusive: str(c.exclusive),
        sections,
      })
  }
  return ensureContent(result)
}
export function parseText(value: string, term: string, prog: Programme): ImportPackage {
  const text = value
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim()
  if (!text || text.length > MAX_BYTES) throw Error('请选择小于 8 MB 的有效文件，或粘贴班次信息。')
  if (/^(?:<!doctype|<html|<script)/i.test(text))
    throw Error('请复制网页可见文字，不要上传带登录信息的 HTML 源文件。')
  if (/^(?:\[|\{)/.test(text)) {
    let data
    try {
      data = JSON.parse(text)
    } catch {
      throw Error('JSON 内容不完整，请重新导出原文件。')
    }
    return parseJSON(data, term, prog)
  }
  if (/(?:^|\n)\s*Course\s*[:：]\s*[A-Z]+[0-9]+/i.test(text) || /Courses Offered in /i.test(text))
    return aimsBlocks(text, term)
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';'],
  })
  if (parsed.errors.some((e) => e.type === 'Quotes')) throw Error('CSV 引号不成对，请检查后再导入。')
  return parseRows(parsed.data, term)
}
export function sampleCSV(term: string) {
  const start =
    term.slice(0, 4) + '-' + (term.endsWith('02') ? '01' : term.endsWith('09') ? '09' : '06') + '-14'
  const end =
    term.slice(0, 4) + '-' + (term.endsWith('02') ? '04' : term.endsWith('09') ? '11' : '07') + '-15'
  return toCSV([
    csvHeader,
    [
      term,
      'TEST5001',
      '示例课程（请整行替换）',
      '90001',
      'S01',
      '3',
      'R',
      '19:00 - 21:50',
      start,
      end,
      '示例教室',
      '示例教师',
      '80',
      '12',
      'Y',
      '',
      '',
      '',
      'Main Campus',
      'N',
      'English',
    ],
  ])
}
