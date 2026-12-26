import * as OpenCC from 'opencc-js'
import type { Programme, Category, Requirement } from '../src/domain/model'
import { coursePattern } from '../src/domain/section'
const toCN = OpenCC.Converter({ from: 'hk', to: 'cn' })
const colleges: Record<string, string> = {
  'CityUHK Academy of Innovation': '创新学院',
  'College of Biomedicine': '生物医学院',
  'College of Business': '商学院',
  'College of Computing': '计算学院',
  'College of Engineering': '工学院',
  'College of Liberal Arts and Social Sciences': '人文社会科学院',
  'College of Science': '理学院',
  'Jockey Club College of Veterinary Medicine and Life Sciences': '赛马会动物医学及生命科学院',
  'School of Creative Media': '创意媒体学院',
  'School of Energy and Environment': '能源及环境学院',
  'School of Law': '法律学院',
}
type ProgrammeSource = { school: string; unit: string; title: string; href: string }
export type GroupSource = { headings: string[]; codes: string[] }
type RawRequirements = {
  groups?: GroupSource[]
  rows: string[][]
  links: string[]
  credits?: string
  catalogue?: string
  note?: string
}
export type CatalogueSnapshot = {
  programmes: ProgrammeSource[]
  pgDetails: Record<string, RawRequirements>
}
export const clean = (x: string) => x.normalize('NFKC').replace(/\s+/g, ' ').trim()
export const normalId = (id: string) => id.replace(/_M$/, '/M')
function groupKind(heading: string): Category {
  const tokens = heading
    .toLowerCase()
    .match(
      /electives?|optional courses?|core courses?|core modules?|compulsory|mandatory|research methodology|core requirements?|core credits?/g,
    )
  const key = tokens?.at(-1)
  return key ? (/elective|optional/.test(key) ? '选修' : '核心') : '专业课'
}
// Some departments put headings alongside nested tables. Keep those labels,
// and avoid imposing a single category if a course is core in one stream only.
export function byTable(courses: Requirement[], tables: GroupSource[], id = '') {
  const roles = new Map<string, { kinds: Set<Category>; groups: Set<string> }>()
  let inherited: Category = '专业课',
    stream = ''
  for (const table of tables) {
    const lines = table.headings.map(clean)
    if (lines.some((s) => /Intermediate Award|Postgraduate (?:Diploma|Certificate) in /i.test(s))) break
    const found = lines
      .filter(
        (v) =>
          v.length < 150 &&
          /^(?!Students? |Applicants? |Participants? |At least |Any one of |Remarks?:|[0-9]+ credits? of )/i.test(
            v,
          ) &&
          /\b(?:core|electives?|compulsory|mandatory|optional courses?)\b/i.test(v),
      )
      .at(-1)
    const focuses = lines.filter(
      (v) =>
        v.length < 105 &&
        (/\bStream(?:\s*#)?$/.test(v) ||
          /^(?:Stream|Track) (?:\d+|[IVX]+)[:.]/i.test(v) ||
          /^Cluster [A-Z]:/.test(v) ||
          /^[\w ]+ Stream \(/.test(v)) &&
        !/^(?:Students?|The programme|Core Courses for |Applicants?)/i.test(v),
    )
    const focus = id === 'MACH1' ? focuses.join(' / ') : focuses.at(-1)
    // In BIS and Law, each stream contains its own independently numbered course lists.
    if (
      !['MSBISA', 'LLM3'].includes(id) &&
      lines.some((v) =>
        /^(?:\d+[.)]\s*)?(?:(?:Programme|Experiential Learning|Research)\s+)?Elective(?:s|\s+Courses?)?\b|^\(iii\)\s*General$/i.test(
          v,
        ),
      )
    )
      stream = ''
    if (focus) stream = focus
    if (id === 'MSAIFS' && lines.some((v) => /^1\.\s*Core Courses/.test(v))) stream = ''
    if (id === 'MSEGEV' && lines.includes('(iii) General')) stream = 'General Electives'
    const keyword = found?.match(/\b(core|electives?|compulsory|mandatory|optional)\b/gi)?.at(-1)
    if (keyword) inherited = /elective|optional/i.test(keyword) ? '选修' : '核心'
    const separate = lines.find((v) =>
      /^\d+[.)]\s*(?:Global Learning\b|Courses for Respective Stream\b|Course to be offered in (?:exceptional|special) circumstances)/i.test(
        v,
      ),
    )
    if (separate) {
      inherited = '专业课'
      if (!focus) stream = ''
    }
    const label = lines
      .filter(
        (v) =>
          v.length < 120 &&
          /\b(?:core|electives?|group|compulsory|mandatory|optional|pillar|project courses|track)\b/i.test(
            v,
          ) &&
          !/^(Students?|The |\*|From |At least |Applicants?|Participants?)\b/i.test(v),
      )
      .at(-1)
    const except = lines.some((v) => /\bexcept\s*:$/i.test(v))
    const caption = [stream, except ? '排除清单（该方向不计作选修）' : (separate ?? label)]
      .filter((v, i, a) => v && a.indexOf(v) === i)
      .join(' · ')
    for (const raw of table.codes) {
      const code = raw
        .replace(/[†^*#@‡$]+$/g, '')
        .trim()
        .toUpperCase()
      const existing = roles.get(code) ?? { kinds: new Set<Category>(), groups: new Set<string>() }
      if (except) existing.kinds.add('专业课')
      else if (inherited !== '专业课' || separate || stream) existing.kinds.add(inherited)
      if (caption) existing.groups.add(caption)
      roles.set(code, existing)
    }
  }
  return courses.map((c) => {
    const context = roles.get(c.code)
    if (!context) return c
    const role = context.kinds.size > 1 ? '专业课' : ([...context.kinds][0] ?? c.kind)
    return { ...c, kind: role, groups: context.groups.size ? [...context.groups] : c.groups }
  })
}
export function parsePool(data: RawRequirements, id: string) {
  const pool = new Map<string, Requirement>()
  let group = '',
    kind: Category = '专业课',
    stream = '',
    pending = false
  for (const row of data.rows) {
    let [code = '', title = '', cr = ''] = row.map(clean)
    if (row.length === 1) {
      if (/^Related Links$|^Professional Recognition$/i.test(code)) break
      if (/Programme Requirements( Catalogue Term.*)?$/i.test(code)) continue
      if (/^.{3,72} Stream$/i.test(code)) stream = code
      const category = groupKind(code)
      if (category !== '专业课' || /^(?:\d+[. )]|[a-z]\)|Group\s|[A-Z].{1,42}:?$)/.test(code)) {
        group = code.length > 165 ? code.slice(0, 86) + '…' : code
        kind = category
        pending = true
      }
      if (id === 'MSAIB' && /Business Group/i.test(code)) {
        pending = true
        kind = '核心'
        group = 'Business Group · 9 credits'
      }
      if (id === 'MSAIB' && /AI Group/i.test(code)) {
        pending = true
        kind = '核心'
        group = 'AI Group · 9 credits'
      }
      continue
    }
    if (/Course Code/i.test(code)) {
      if (!pending) {
        group = ''
        kind = '专业课'
      }
      pending = false
      continue
    }
    code = code
      .toUpperCase()
      .replace(/[†^*#@‡$]+$/g, '')
      .replace(/\s/g, '')
    if (!coursePattern.test(code) || !title) continue
    const previous = pool.get(code)
    const remark = clean(row[3] ?? '')
    const keepRemark = remark && !/^(?:or|[-*#@†^]+)$/i.test(remark)
    const context = [stream, group].filter(Boolean).join(' · ')
    if (previous) {
      if (keepRemark && !previous.remarks?.includes(remark)) (previous.remarks ??= []).push(remark)
      if (!previous.groups.includes(context) && context) previous.groups.push(context)
      if (previous.kind !== kind) previous.kind = '专业课'
    } else
      pool.set(code, {
        code,
        title,
        kind,
        credits: /^(?:\d+|\d*\.\d+)$/.test(cr) ? Number(cr) : null,
        groups: context ? [context] : [],
        ...(keepRemark ? { remarks: [remark] } : {}),
      })
  }
  for (let link of data.links) {
    link = link.replace(/[†^*#@‡$]+$/g, '').replace(/\s/g, '')
    if (coursePattern.test(link) && !pool.has(link))
      pool.set(link, { code: link, title: link, kind: '专业课', credits: null, groups: [] })
  }
  const courses = data.groups?.length ? byTable([...pool.values()], data.groups, id) : [...pool.values()]
  return courses
}
export function buildCatalogue(
  src: CatalogueSnapshot,
  cohort: number,
  type: Programme['type'],
): Programme[] {
  return src.programmes.flatMap((item) => {
    const file = item.href
      .split('/')
      .at(-1)!
      .replace(/\.htm$/i, '')
    const id = normalId(file)
    const [en, ...zh] = item.title.split('\n')
    const chinese = clean(zh.join(' '))
    if (!/碩士/.test(chinese) && !/^((Executive )?Master )/i.test(en)) return []
    if (type !== 'taught' || /Master of Philosophy|\bMPhil\b|Doctor of |哲學碩士|博士/i.test(item.title))
      return []
    const data = src.pgDetails[file]
    if (!data) throw Error('专业资料缺失 ' + file)
    let name = toCN(chinese)
      .replace(/^(.+)哲学硕士$/, '$1')
      .replace(/^(?:理学|文学|社会科学|法学|艺术|深造)?硕士\(([^)]+)\)(.*)$/, '$1$2')
      .replace(/硕士$/, '')
      .trim()
    const suffix: Record<string, string> = {
      'EMBA(T)': '清华合作',
      'EMBA(P)': '中文授课',
      'EMBA(HK)': '香港',
      MSCBDA2: '信息系统系',
      MSCBDA3: '决策分析与运营系',
      MACM: 'MA',
      MFACM: 'MFA',
    }
    if (suffix[id]) name += '（' + suffix[id] + '）'
    const title = clean(en),
      aliases = [file, ...title.matchAll(/\(([A-Z]{2,8})\)/g)].map((v) =>
        typeof v === 'string' ? v : v[1],
      )
    if (id === 'MSAIB') aliases.push('AIB', '商业人工智能', '商科人工智能')
    if (id === 'MSCBDA3' || id === 'MSCBDA2') aliases.push('BDA', '商业数据分析')
    if (id === 'MSBISA') aliases.push('BIS', 'MSBISB')
    if (id === 'MSDS1') aliases.push('DS', 'Data Science')

    const prog: Programme = {
      id,
      name: name || title,
      chinese,
      title,
      school: colleges[item.school] ?? item.school,
      unit: item.unit,
      type,
      cohort,
      url: item.href,
      credits: data.credits || '',
      catalogue: data.catalogue || '',
      courses: parsePool(data, id),
      aliases: [...new Set(aliases)],
      note: data.note,
    }
    return [prog]
  })
}
