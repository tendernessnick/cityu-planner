export type ProgrammeKind = 'taught' | 'research'
export type Category = '核心' | '选修' | '专业课' | '其他'
export type Requirement = {
  code: string
  title: string
  credits: number | null
  kind: Category
  groups: string[]
  /** 培养方案 Remarks 列，和 AIMS 里的注册限制分别保留。 */
  remarks?: string[]
}
export type Programme = {
  id: string
  name: string
  chinese: string
  title: string
  school: string
  unit: string
  type: ProgrammeKind
  cohort: number
  url: string
  credits: string
  catalogue: string
  courses: Requirement[]
  note?: string
  aliases?: string[]
}
export type Profile = {
  cohort: number
  programme: string
  /** AIMS 的 programme 可与目录文件名不同，如 CS3/M。 */
  registration: string
  stream: string
  major: string
}
export type Meeting = {
  days: string
  start: string
  end: string
  from: string
  to: string
  room: string
  instructor: string
}
export type Section = {
  crn: string
  label: string
  credits: number | null
  campus: string
  web: string
  level: string
  available: number | null
  capacity: number | null
  waitlist: string
  medium: string
  notes: string[]
  meetings: Meeting[]
  asOf: string
  source?: 'import' | 'manual'
  seatsOnly?: boolean
}
export type Course = {
  code: string
  title: string
  unit: string
  prereq: string
  exclusive: string
  sections: Section[]
}
export type Schedule = {
  schema: 'cityu.schedule/v1'
  term: string
  courses: Course[]
}
export type ImportPackage = Schedule & { programme?: Programme }
export type Item = { course: Course; section: Section }
export type Status = { blocked: string[]; checks: string[]; direct: boolean }
export type Candidate = {
  course: Course
  requirement?: Requirement
  sections: Section[]
  restricted: Section[]
  direct: boolean
  kind: Category
}
export type Plan = {
  id: string
  name: string
  profile: Profile
  term: string
  crns: string[]
  updated: string
  items: Item[]
}
export type LocalData = {
  profile: Profile
  term: string
  drafts: Record<string, string[]>
  plans: Plan[]
  programmes: Programme[]
  imports: Record<string, ImportPackage>
  /** 体验方案与个人草稿独立。 */
  sample: boolean
}
export const dayKeys = 'MTWRFSU'
export const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
export const defaultProfile: Profile = {
  cohort: 2026,
  programme: 'MSAIB',
  registration: 'MSAIB',
  stream: '',
  major: '',
}
export const yearString = (year: number) => year + '/' + String((year + 1) % 100).padStart(2, '0')
export const termYear = (term: string) => Number(term.slice(0, 4)) - (term.endsWith('09') ? 0 : 1)
export const termName = (term: string) =>
  term.endsWith('09') ? 'A 学期' : term.endsWith('02') ? 'B 学期' : '暑期'
export const termCodes = (year: number) => [year + '09', year + 1 + '02', year + 1 + '06']
export const termFull = (term: string) => yearString(termYear(term)) + ' ' + termName(term)
export const courseURL = (code: string, year: number) =>
  'https://www.cityu.edu.hk/catalogue/pg/' +
  yearString(year).replace('/', '') +
  '/course/' +
  encodeURIComponent(code) +
  '.htm'
export const aimURL = 'https://auth.cityu.edu.hk/'
export const catalogueURL = 'https://www.cityu.edu.hk/en/academic/catalogue'
export const identity = (profile: Profile, term: string) =>
  [profile.cohort, profile.programme, profile.registration, profile.stream, profile.major, term].join('|')
export const createLocal = (): LocalData => ({
  profile: { ...defaultProfile },
  term: '202702',
  drafts: {},
  plans: [],
  programmes: [],
  imports: {},
  sample: true,
})
export const termTitles = (term: string) =>
  term.endsWith('06')
    ? 'Summer ' + term.slice(0, 4)
    : 'Semester ' + (term.endsWith('09') ? 'A' : 'B') + ' ' + yearString(termYear(term))
