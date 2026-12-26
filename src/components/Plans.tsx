import { useState } from 'react'
import { courseGroup } from '../domain/courseGroups'
import { annualSummary, goalName } from '../domain/annual'
import { termName } from '../domain/model'
import type { YearCheck } from '../domain/academicSelection'
import { isExclusion } from '../domain/catalogueRules'
import {
  ArrowRight,
  BookOpen,
  Check,
  CircleAlert,
  Download,
  FolderOpen,
  Trash2,
  CalendarDays,
  FileSpreadsheet,
  Image,
  Copy,
  Printer,
  GraduationCap,
} from 'lucide-react'
import {
  aimURL,
  courseURL,
  termFull,
  yearString,
  type Item,
  type Plan,
  type Profile,
  type Programme,
  type Schedule,
} from '../domain/model'
import { colourIndex, planChecks, totals, makeCandidates, yearRestriction } from '../domain/planner'
import { meetingLabel } from '../domain/time'
import { Empty, External, Modal, SummaryName, Tag } from './common'
import { saveImage, saveCSV, saveCalendar } from '../domain/export'
function CompactRows({ items }: { items: Item[] }) {
  return (
    <div className="compact-rows">
      {items.map(({ course: c, section: s }) => (
        <div key={s.crn} className={'compact-row hue-' + colourIndex(c.code)}>
          <i />
          <div>
            <b>
              {c.code} · {s.label}
            </b>
            <span>{s.meetings.map((m) => meetingLabel(m)).join(' / ')}</span>
          </div>
          <span className="small">CRN {s.crn}</span>
        </div>
      ))}
    </div>
  )
}
export function Review({
  yearIssues,
  items,
  term,
  programme,
  profile,
  onSave,
  onClose,
  existing,
}: {
  items: Item[]
  yearIssues: string[]
  term: string
  programme: Programme
  profile: Profile
  onSave: (name: string) => void
  onClose: () => void
  existing: number
}) {
  const [name, setName] = useState(termFull(term) + ' · 方案 ' + (existing + 1))
  const { notes, errors: localErrors } = planChecks(items, profile, programme, term),
    errors = [...localErrors, ...yearIssues],
    info = totals(items)
  return (
    <Modal
      onClose={onClose}
      title="保存选课方案"
      subtitle={
        <>
          <SummaryName p={programme} /> · {info.courses} 门课 · {info.credits} 学分
        </>
      }
      footer={
        <>
          <button className="soft" onClick={onClose}>
            继续调整
          </button>
          <button
            className="primary"
            disabled={!name.trim() || !!errors.length || !items.length}
            onClick={() => onSave(name.trim())}
          >
            <Check size={17} />
            确认保存
          </button>
        </>
      }
    >
      <label className="field">
        方案名称
        <input data-autofocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <CompactRows items={items} />
      {errors.length > 0 && (
        <div className="notice red">
          <b>请先解决以下问题</b>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {notes.length > 0 && (
        <div className="notice">
          <b>注册前还需核对</b>
          <ul>
            {notes.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="secondary small">
        方案只保存在本浏览器。模拟选课不会占用名额，请到 AIMS 办理正式注册。
      </p>
    </Modal>
  )
}
export function Plans({
  plans,
  list,
  onOpen,
  onDelete,
  onExport,
  onBack,
}: {
  plans: Plan[]
  list: Programme[]
  onOpen: (p: Plan) => void
  onDelete: (p: Plan) => void
  onExport: (p: Plan) => void
  onBack: () => void
}) {
  return (
    <section className="panel glass plans-panel">
      {plans.length === 0 ? (
        <Empty>
          <FolderOpen size={38} />
          <h2>还没有保存方案</h2>
          <p>在模拟选课中选择班次，保存后就可以在这里对比和导出。</p>
          <button className="primary" onClick={onBack}>
            开始选课
            <ArrowRight size={16} />
          </button>
        </Empty>
      ) : (
        <div className="plan-grid">
          {plans.map((p) => {
            const prog = list.find((q) => q.cohort === p.profile.cohort && q.id === p.profile.programme)
            const info = totals(p.items)
            return (
              <article key={p.id} className="plan-card">
                <div className="row spread">
                  <Tag tone="blue">{termFull(p.term)}</Tag>
                  <button aria-label={'删除 ' + p.name} onClick={() => onDelete(p)} className="icon-btn">
                    <Trash2 size={16} />
                  </button>
                </div>
                <h2>{p.name}</h2>
                <p className="secondary small">
                  {prog?.name || p.profile.programme} · {p.profile.registration} · {info.courses} 门课 ·{' '}
                  {info.credits} 学分
                </p>
                <CompactRows items={p.items} />
                <div className="row spread plan-actions">
                  <button className="soft" onClick={() => onExport(p)}>
                    <Download size={16} />
                    导出
                  </button>
                  <button className="primary" onClick={() => onOpen(p)}>
                    载入方案
                    <ArrowRight size={16} />
                  </button>
                </div>
                <p className="tiny secondary">保存于 {p.updated}（香港时间）</p>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
export function ExportDialog({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const [notice, setNotice] = useState('')
  const dated = plan.items.some((x) => x.section.meetings.some((m) => m.days && m.from && m.start))
  const copy = async () => {
    const content = plan.items.map((x) => x.section.crn).join(', ')
    try {
      await navigator.clipboard.writeText(content)
      setNotice('已复制 ' + content)
    } catch {
      setNotice('请手动复制下方 CRN。')
    }
  }
  const perform = async (fn: () => void | string | Promise<unknown>) => {
    try {
      const info = await fn()
      setNotice(typeof info === 'string' ? info : '文件已生成，请查看浏览器下载。')
    } catch (e) {
      setNotice((e as Error).message)
    }
  }
  return (
    <Modal
      title="导出课表"
      subtitle={
        plan.profile.programme + ' · ' + termFull(plan.term) + ' · ' + plan.items.length + ' 个班次'
      }
      onClose={onClose}
    >
      <div className="export-options">
        <button onClick={() => perform(() => saveImage(plan))}>
          <Image />
          <span>
            <b>课表图片</b>
            <small>高清 PNG，适合保存到手机</small>
          </span>
          <Download size={18} />
        </button>
        <button onClick={() => perform(() => saveCalendar(plan))} disabled={!dated}>
          <CalendarDays />
          <span>
            <b>日历文件</b>
            <small>
              {dated ? 'ICS，按实际起止日期及香港时间生成' : '没有同时含上课时间和教学日期的班次'}
            </small>
          </span>
          <Download size={18} />
        </button>
        <button onClick={() => perform(() => saveCSV(plan))}>
          <FileSpreadsheet />
          <span>
            <b>班次明细</b>
            <small>Excel 可直接打开的 CSV，包含日期、房间与余位</small>
          </span>
          <Download size={18} />
        </button>
        <button onClick={copy}>
          <Copy />
          <span>
            <b>复制 CRN</b>
            <small>便于在学校系统逐项核对</small>
          </span>
          <ArrowRight size={18} />
        </button>
        <button onClick={() => window.print()}>
          <Printer />
          <span>
            <b>打印或存为 PDF</b>
            <small>按班次列出完整选课信息</small>
          </span>
          <ArrowRight size={18} />
        </button>
      </div>
      <div className="soft-box selectable">CRN　{plan.items.map((x) => x.section.crn).join(', ')}</div>
      {notice && (
        <p role="status" className="notice info">
          {notice}
        </p>
      )}
      <p className="small secondary">
        日历按香港时间生成。2026/27 学年跨度达 15
        天的常规班默认跳过校历假期与非教学日，短期班保留原表。特殊安排、补课和考试请向院系核对。
      </p>
    </Modal>
  )
}
export function Curriculum({
  yearCheck,
  programme: p,
  profile,
  schedule,
  items,
  onClose,
  onEdit,
}: {
  programme: Programme
  profile: Profile
  yearCheck: YearCheck
  schedule: Schedule
  items: Item[]
  onClose: () => void
  onEdit: () => void
}) {
  const ids = new Set(items.map((i) => i.course.code))
  const byCode = new Map(makeCandidates(schedule, profile, p, true).map((c) => [c.course.code, c]))
  const record = (code: string) => byCode.get(code)
  const excluded = p.courses.filter(isExclusion)
  const eligible = (code: string) => {
    const candidate = record(code)
    if (!candidate || yearRestriction(candidate.requirement, schedule.term, profile.cohort)) return 0
    return candidate.sections.filter((s) => !yearCheck.issues.has(s.crn)).length
  }
  const progress = annualSummary(p, [...yearCheck.terms, { term: schedule.term, items }]).groups
  const credits = totals(items).credits
  return (
    <Modal
      title={p.name}
      subtitle={p.title}
      wide
      onClose={onClose}
      footer={
        <>
          <button className="soft" onClick={onEdit}>
            设置专业及分流
          </button>
          {p.url && <External href={p.url}>校方原页</External>}
        </>
      }
    >
      <div className="soft-box curriculum-intro">
        <div className="row">
          <GraduationCap size={21} />
          <b>
            {p.id} · {yearString(p.cohort)} 级
          </b>
        </div>
        <p>{p.unit}</p>
        <p>
          本学期已选 {credits} 学分{p.credits ? '。校方列出的毕业学分信息为 ' + p.credits : ''}
        </p>
        {p.catalogue && <p>校方要求生效学期（Catalogue Term）　{p.catalogue}</p>}
        {p.note && <p>{p.note}</p>}
      </div>
      {progress.length > 0 && (
        <>
          <h3 className="progress-heading">学年分组进度</h3>
          <div className="goal-grid group-progress">
            {progress.map((g) => (
              <div
                key={g.group}
                title={g.group}
                className={
                  'tone-' + g.tone + ' group-' + g.tone + (g.name === '核心选修' ? ' is-core-elective' : '')
                }
              >
                <span>{goalName(g.name)}</span>
                <b>
                  {g.amount} / {g.target} 学分
                </b>
                <progress
                  aria-label={goalName(g.name) + ' 学年进度'}
                  value={Math.min(g.amount, g.target)}
                  max={g.target}
                />
                <small>
                  {g.tone === 'ai' && p.id === 'MSAIB'
                    ? '3 门均须修读'
                    : g.tone === 'business' && p.id === 'MSAIB'
                      ? '6 门中选够 9 学分'
                      : g.amount >= g.target
                        ? '本组学分已达标'
                        : '还差 ' + Math.round((g.target - g.amount) * 100) / 100 + ' 学分'}
                </small>
              </div>
            ))}
          </div>
          <p className="small secondary">
            按 A、B、暑期草稿合计。额外开放课不计入分组，正式学分以 DegreeWorks 为准。
          </p>
        </>
      )}
      <div className="panel-heading">
        <h3>
          <BookOpen size={17} />
          培养方案 · {p.courses.length - excluded.length} 门
          {excluded.length > 0 ? '，另有 ' + excluded.length + ' 项方向排除说明' : ''}
        </h3>
      </div>
      {p.courses
        .filter((c) => !isExclusion(c))
        .map((c) => (
          <a
            className="pool-row"
            key={c.code}
            href={courseURL(c.code, p.cohort)}
            target="_blank"
            rel="noreferrer"
          >
            <span>
              <strong>{c.code}</strong>　
              <span className={'kind group-' + courseGroup(c, profile).tone} title={c.groups.join(' / ')}>
                {courseGroup(c, profile).label}
              </span>
              {c.credits != null ? ' · ' + c.credits + ' 学分' : ''}
              <small>{c.title}</small>
              {c.kind === '专业课' && c.groups.length > 0 && <small>{c.groups.join(' / ')}</small>}
              {yearRestriction(c, schedule.term, profile.cohort) && (
                <small>{yearRestriction(c, schedule.term, profile.cohort)}</small>
              )}
            </span>
            <Tag tone={ids.has(c.code) ? 'green' : eligible(c.code) ? 'blue' : ''}>
              {ids.has(c.code)
                ? '已选'
                : yearCheck.byCode.has(c.code)
                  ? yearCheck.byCode.get(c.code)!.map(termName).join('、') + '已选'
                  : eligible(c.code)
                    ? eligible(c.code) + ' 班'
                    : record(c.code)
                      ? '受限'
                      : '本期未匹配'}
            </Tag>
          </a>
        ))}
      {!!excluded.length && (
        <details className="soft-box">
          <summary>查看方向排除说明 · {excluded.length} 项</summary>
          <p>{excluded[0].groups.join(' / ')}</p>
          <p>{excluded.map((c) => c.code).join('、')}</p>
        </details>
      )}
      {!p.courses.length && <p className="secondary">课程清单尚未发布，可以从校方原页核对，或自行导入。</p>}
      <p className="small secondary">
        分类按学校目录的课程组整理。多个方向共用同一课程时，请点开官方培养方案确认所属组别、最低学分及豁免。课表中的额外开放课不计入本清单。
      </p>
    </Modal>
  )
}
export function Confirm({
  title,
  text,
  action,
  onConfirm,
  onClose,
  destructive = false,
}: {
  title: string
  text: string
  action: string
  onConfirm: () => void
  onClose: () => void
  destructive?: boolean
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="soft" onClick={onClose}>
            取消
          </button>
          <button className={destructive ? 'primary destructive' : 'primary'} onClick={onConfirm}>
            {action}
          </button>
        </>
      }
    >
      <p className="confirm-copy">
        <CircleAlert size={19} />
        {text}
      </p>
    </Modal>
  )
}
export function PrintPlan({ plan }: { plan: Plan }) {
  return (
    <section className="print-only">
      <h1>{plan.name}</h1>
      <p>
        {plan.profile.registration} · {termFull(plan.term)} · {totals(plan.items).credits} 学分 · 香港时间
      </p>
      <table>
        <thead>
          <tr>
            <th>课程</th>
            <th>班次 / CRN</th>
            <th>上课安排</th>
            <th>地点 / 教师</th>
            <th>学分</th>
          </tr>
        </thead>
        <tbody>
          {plan.items.flatMap((i) =>
            i.section.meetings.map((m, n) => (
              <tr key={i.section.crn + n}>
                <td>
                  {i.course.code}
                  <br />
                  {i.course.title}
                </td>
                <td>
                  {i.section.label}
                  <br />
                  {i.section.crn}
                </td>
                <td>
                  {meetingLabel(m)}
                  <br />
                  {m.from} – {m.to}
                </td>
                <td>
                  {m.room}
                  <br />
                  {m.instructor}
                </td>
                <td>{n === 0 ? i.section.credits : '同班'}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
      <p>CityU Planner · 仅供模拟，正式选课以 AIMS 为准。{aimURL}</p>
    </section>
  )
}
