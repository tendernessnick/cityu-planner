import { useMemo, useState } from 'react'
import {
  Search,
  X,
  Plus,
  Check,
  Shuffle,
  Minus,
  ChevronDown,
  SlidersHorizontal,
  Info,
  Clock3,
  MapPin,
  BookOpen,
  RotateCw,
  Upload,
  TriangleAlert,
  ArrowRight,
} from 'lucide-react'
import type { Candidate, Item, Profile, Programme, Schedule, Section } from '../domain/model'
import { courseURL, dayKeys, dayNames, termYear, termName } from '../domain/model'
import {
  assess,
  colourIndex,
  conflictsWith,
  creditLabel,
  yearRestriction,
  hasReq,
  makeCandidates,
  replacement,
  seats,
  sortText,
} from '../domain/planner'
import { meetingLabel, calendarNote } from '../domain/time'
import type { YearCheck, OtherIssue } from '../domain/academicSelection'
import { courseGroup, hasSplitCore, hasSeparateCoreElectives } from '../domain/courseGroups'
import { isExclusion, sameTermLimits } from '../domain/catalogueRules'
import { Empty, External, Modal, Segments, Select, Tag } from './common'
export type CourseProps = {
  initialGroup?: string
  yearCheck: YearCheck
  onJump: (term: string) => void
  term: string
  schedule: Schedule
  profile: Profile
  programme: Programme
  items: Item[]
  onPick: (item: Item) => void
  onOpen: (item: Item) => void
  onPreview: (item?: Item) => void
  onImport: () => void
  onSuggest: () => void
  onRetry: () => void
  onCurriculum: () => void
  reason: string
}
const match = (s: Section, q: string, day: string, space: boolean, web: boolean) =>
  (!q ||
    sortText([s.crn, s.label, ...s.meetings.flatMap((m) => [m.instructor, m.room])].join(' ')).includes(
      q,
    )) &&
  (!day || s.meetings.some((m) => m.days.includes(day))) &&
  (!space || Number(s.available) > 0) &&
  (!web || s.web.toUpperCase() === 'Y')
function Slots({ candidate, options, p }: { candidate: Candidate; options: Section[]; p: CourseProps }) {
  const course = candidate.course
  const limit = yearRestriction(candidate.requirement, p.term, p.profile.cohort)
  const multipleCredits =
    new Set(options.filter((s) => Number(s.credits) > 0).map((s) => s.credits)).size > 1
  return (
    <div className="slots">
      {options.map((s) => {
        const item = { course, section: s },
          picked = p.items.some((x) => x.section.crn === s.crn),
          swap = replacement(p.items, item)
        const clashed = conflictsWith(p.items, item),
          status = assess(s, p.profile, p.programme)
        const brief = picked ? '移除' : swap ? '换班' : '加入'
        const other = p.yearCheck.issues.get(s.crn)
        const disabled = !picked && Boolean(limit || other || p.yearCheck.missing.length)
        const action = disabled ? other?.short || (limit ? '年级受限' : '待核对') : brief
        const preview = () => p.onPreview(!picked && !disabled ? item : undefined)
        return (
          <div
            className={'slot ' + (picked ? 'picked' : '')}
            key={s.crn}
            onMouseEnter={preview}
            onMouseLeave={() => p.onPreview()}
            onFocus={preview}
            onBlur={() => p.onPreview()}
          >
            <div className="row spread">
              <div className="row slot-name">
                <b>{s.label}</b>
                <span>CRN {s.crn}</span>
              </div>
              <span
                title="剩余名额 / 班次容量"
                className={'seat ' + (s.available === 0 ? 'full' : s.available == null ? 'muted' : '')}
              >
                {seats(s)}
              </span>
            </div>
            <button
              className="slot-details"
              onClick={() => p.onOpen(item)}
              title={'班次详情 ' + course.code + ' ' + s.label}
            >
              <span className="slot-times">
                {s.meetings.slice(0, 2).map((m, i) => (
                  <span key={i}>
                    <Clock3 size={13} />
                    {meetingLabel(m)}
                    {m.room && <span>{m.room}</span>}
                  </span>
                ))}
                {s.meetings.length > 2 && <small>另有 {s.meetings.length - 2} 个时段</small>}
              </span>
              <span className="slot-instructor">
                {s.meetings.find((m) => m.instructor)?.instructor || '教师待定'}
              </span>
            </button>
            <div className="row conditions">
              {other && other.kind !== '重复' && <Tag tone="orange">{other.message}</Tag>}
              {s.web === 'N' && <Tag tone="orange">非网选</Tag>}
              {s.credits === 0 && <Tag>零学分</Tag>}
              {multipleCredits && Number(s.credits) > 0 && <Tag>{s.credits} 学分</Tag>}
              {status.checks.length > 0 && <Tag tone="orange">核对限制</Tag>}
              {clashed.length > 0 && <Tag tone="red">与 {clashed[0].course.code} 冲突</Tag>}
            </div>
            <div className="row spread slot-bottom">
              <button className="more-link" onClick={() => p.onOpen(item)}>
                <Info size={14} />
                查看详情
              </button>
              <button
                className={'action-mini ' + (picked ? 'selected' : '')}
                disabled={disabled}
                aria-label={action + ' ' + course.code + ' ' + s.label}
                onClick={() => {
                  p.onPreview()
                  p.onPick(item)
                }}
              >
                {disabled ? null : picked ? (
                  <Minus size={15} />
                ) : swap ? (
                  <RotateCw size={14} />
                ) : (
                  <Plus size={15} />
                )}
                {action}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
export function Courses(p: CourseProps) {
  const [query, setQuery] = useState(''),
    [tab, setTab] = useState(p.initialGroup ?? '全部'),
    [filters, setFilters] = useState(false)
  const [day, setDay] = useState(''),
    [onlySpace, setSpace] = useState(false),
    [web, setWeb] = useState(false),
    [noClash, setNoClash] = useState(false)
  const [open, setOpen] = useState('')
  const rows = useMemo(
    () => makeCandidates(p.schedule, p.profile, p.programme, true),
    [p.schedule, p.profile, p.programme],
  )
  const selected = new Set(p.items.map((x) => x.section.crn))
  const split = hasSplitCore(p.programme)
  const separateElectives = !split && hasSeparateCoreElectives(p.programme)
  const [groupFilter, setGroupFilter] = useState('')
  const subgroups = Array.from(
    new Set(
      rows
        .filter((r) => r.requirement && r.sections.length)
        .map((r) => courseGroup(r.requirement, p.profile).label),
    ),
  )
  const currentGroup = subgroups.includes(groupFilter) ? groupFilter : ''

  const q = sortText(query),
    active = !!day || onlySpace || web || noClash || !!currentGroup
  const list = rows.flatMap((c) => {
    const item = c.course
    if (tab === '已选' && !c.sections.some((s) => selected.has(s.crn))) return []
    const group = courseGroup(c.requirement, p.profile)
    if (tab === '核心' && !['core', 'ai', 'business'].includes(group.tone)) return []
    if (tab === '选修' && (group.tone !== 'elective' || (separateElectives && group.label === '核心选修')))
      return []
    if (tab === '核心选修' && group.label !== '核心选修') return []
    if ((tab === 'ai' || tab === 'business') && group.id !== tab) return []
    if (currentGroup && group.label !== currentGroup) return []
    const sectionQuery = sortText(
      [item.code, item.title, item.unit, group.label, group.title].join(' '),
    ).includes(q)
      ? ''
      : q
    const available = c.sections.filter(
      (s) =>
        match(s, sectionQuery, day, onlySpace, web) &&
        (!noClash ||
          (!p.yearCheck.issues.has(s.crn) &&
            !yearRestriction(c.requirement, p.term, p.profile.cohort) &&
            !conflictsWith(p.items, { course: item, section: s }).length)),
    )
    return available.length ? [{ ...c, available }] : []
  })
  const clear = () => {
    setDay('')
    setGroupFilter('')
    setSpace(false)
    setWeb(false)
    setNoClash(false)
    setQuery('')
    setTab('全部')
  }
  const basic = p.programme.courses.some((c) => ['核心', '选修'].includes(c.kind))
  const resetOpen = (s: string) => {
    setOpen('')
    setTab(s)
    setGroupFilter('')
    p.onPreview()
  }
  return (
    <div className="sidebar-content courses">
      <div className="panel-heading">
        <h2>
          课程库<span className="count">{list.length}</span>
        </h2>
        <span className="row course-tools">
          {rows.some((c) => c.sections.length > 0) && (
            <button className="text-btn accent" onClick={p.onSuggest}>
              <Shuffle size={15} />
              自动排班
            </button>
          )}
          <button
            className={'text-btn ' + (active || filters ? 'accent' : '')}
            onClick={() => setFilters(!filters)}
            aria-expanded={filters}
          >
            <SlidersHorizontal size={16} />
            筛选{active && <span className="filter-dot" />}
          </button>
        </span>
      </div>
      <div className="input-wrap">
        <Search size={18} />
        <input
          aria-label="搜索课程"
          placeholder="搜索课号、课程名、教师或 CRN"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button className="minibtn" aria-label="清除课程搜索" onClick={() => setQuery('')}>
            <X size={15} />
          </button>
        )}
      </div>
      {filters && (
        <div className="filter-area course-filter">
          <div className="row spread">
            <Select
              label="上课日"
              value={day}
              options={[['', '所有上课日'], ...dayNames.map((v, i) => [dayKeys[i], v] as [string, string])]}
              onChange={setDay}
            />
            {!split && subgroups.length > 1 && (
              <Select
                label="培养方案分组"
                value={currentGroup}
                onChange={(v) => {
                  setGroupFilter(v)
                  setTab('全部')
                }}
                options={[['', '所有分组'], ...subgroups.map((v) => [v, v] as [string, string])]}
              />
            )}
            <button className="text-btn accent" onClick={clear}>
              重置
            </button>
          </div>
          <div className="row wrap">
            {(
              [
                ['有余位', onlySpace, setSpace],
                ['可网选', web, setWeb],
                ['无冲突', noClash, setNoClash],
              ] as const
            ).map(([name, checked, set]) => (
              <label className="check-line" key={name}>
                <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
                {name}
              </label>
            ))}
          </div>
        </div>
      )}
      <Segments
        label="课程类别"
        value={tab}
        onChange={resetOpen}
        className={split || separateElectives ? 'filter-seg core-filter' : 'filter-seg'}
        options={
          split
            ? [
                ['全部', '全部'],
                ['ai', 'AI Core'],
                ['business', 'Business Core'],
                ['选修', '选修'],
                ['已选', '已选'],
              ]
            : separateElectives
              ? [
                  ['全部', '全部'],
                  ['核心', '核心课'],
                  ['核心选修', '核心选修'],
                  ['选修', '选修'],
                  ['已选', '已选'],
                ]
              : basic
                ? [
                    ['全部', '全部'],
                    ['核心', '核心课'],
                    ['选修', '选修课'],
                    ['已选', '已选'],
                  ]
                : [
                    ['全部', '全部班次'],
                    ['已选', '已选'],
                  ]
        }
      />
      <div className="side-scroll" key={tab + q + day}>
        {p.reason && (
          <div role="status" className="notice">
            <p>{p.reason}</p>
            <div className="row">
              <button className="text-btn accent" onClick={p.onImport}>
                <Upload size={15} />
                导入课程
              </button>
              {p.reason.includes('重试') && (
                <button className="text-btn" onClick={p.onRetry}>
                  重试
                </button>
              )}
            </div>
          </div>
        )}
        {list.map((c) => {
          const item = c.course,
            chosen = c.sections.filter((s) => selected.has(s.crn)),
            yearBlock = yearRestriction(c.requirement, p.term, p.profile.cohort)
          const expanded = open === item.code
          const previous = p.yearCheck.byCode.get(item.code) || []
          const group = courseGroup(c.requirement, p.profile)
          const locked = previous.length > 0

          const zero = c.available.some((s) => s.credits === 0)
          const avail = c.available.filter((s) => s.credits !== 0).map((s) => s.available)
          const free =
            avail.length && avail.every((x) => x !== null)
              ? avail.reduce<number>((a, b) => a + Number(b), 0)
              : null
          return (
            <article
              className={
                'course-row hue-' +
                colourIndex(item.code) +
                (expanded ? ' expanded' : '') +
                (chosen.length ? ' has-pick' : '')
              }
              key={item.code}
            >
              <button
                className="course-trigger"
                onClick={() => {
                  setOpen(expanded ? '' : item.code)
                  p.onPreview()
                }}
                aria-expanded={expanded}
              >
                <span className="course-main">
                  <span className="row course-code">
                    <span className="color-dot" />
                    <strong>{item.code}</strong>
                    <span className={'kind group-' + group.tone} title={group.title}>
                      {c.kind === '其他' ? (c.direct ? '额外开放' : '个人导入') : group.label}
                    </span>
                    <span className="credit">{creditLabel(c.available)}</span>
                  </span>
                  <span className="course-title">{item.title}</span>
                  <span className="course-meta">
                    {chosen.length ? (
                      <span className="chosen-text">已选 {chosen.map((s) => s.label).join('、')}</span>
                    ) : (
                      <span>{c.available.length} 个班次</span>
                    )}
                    <span className="middot">·</span>
                    {locked ? (
                      <span className="other-term">{previous.map(termName).join('、')}已选</span>
                    ) : yearBlock ? (
                      '限第二学年'
                    ) : zero ? (
                      '含配套班'
                    ) : free == null ? (
                      '余位待定'
                    ) : free === 0 ? (
                      '已满'
                    ) : (
                      '共余 ' + free + ' 位'
                    )}
                  </span>
                </span>
                <span className="row-indicator">
                  {expanded ? (
                    <ChevronDown size={17} />
                  ) : chosen.length || locked ? (
                    <Check size={17} strokeWidth={2.4} />
                  ) : (
                    <Plus size={18} />
                  )}
                </span>
              </button>
              {expanded && (
                <>
                  {locked && (
                    <div className="prior-term">
                      <span>本学年已安排这门课，若要改期，请先移除原班次。</span>
                      {previous.map((t) => (
                        <button key={t} className="text-btn accent" onClick={() => p.onJump(t)}>
                          去{termName(t)}调整 <ArrowRight size={13} />
                        </button>
                      ))}
                    </div>
                  )}
                  {c.kind === '其他' && (
                    <p className="notice tiny">培养方案未列出此课，请向院系确认能否计入毕业学分。</p>
                  )}
                  {hasReq(item.prereq) && <p className="condition-line">先修或建议先读 · {item.prereq}</p>}
                  {yearBlock && (
                    <p className="notice tiny">{yearBlock}。可浏览开课信息，暂不能加入本期课表。</p>
                  )}
                  {!yearBlock &&
                    c.requirement?.remarks?.some((r) =>
                      /only|must|approval|not allowed|full.time|compulsory/i.test(r),
                    ) && <p className="condition-line">培养方案另有条件，选班前请查看详情。</p>}
                  <Slots p={p} candidate={c} options={c.available} />
                  {c.restricted.length > 0 && (
                    <p className="tiny note-line">
                      另有 {c.restricted.length} 个班次不符合当前分流或主修条件。
                    </p>
                  )}
                </>
              )}
            </article>
          )
        })}
        {!list.length && !p.reason && (
          <Empty>
            <BookOpen size={29} />
            <strong>
              {rows.length === 0
                ? '本学期暂无匹配班次'
                : tab === '已选'
                  ? '还没有已选课程'
                  : '没有匹配的班次'}
            </strong>
            <span>
              {rows.length === 0
                ? '可以查看培养方案，或导入新发布的资料。'
                : '试试调整类别、关键词或上课日。'}
            </span>
            {rows.length === 0 ? (
              <button className="soft" onClick={p.onImport}>
                导入课程
              </button>
            ) : (
              <button className="soft" onClick={clear}>
                查看全部课程
              </button>
            )}
          </Empty>
        )}
        {p.programme.courses.length > 0 && (
          <button className="manual-row" onClick={p.onCurriculum}>
            <BookOpen size={16} />
            查看全部 {p.programme.courses.filter((c) => !isExclusion(c)).length} 门培养方案课程
            <ArrowRight size={15} />
          </button>
        )}
      </div>
    </div>
  )
}
export function CourseInfo({
  otherIssue,
  item,
  items,
  programme,
  profile,
  term,
  onClose,
  onPick,
  sample,
}: {
  otherIssue?: OtherIssue
  item: Item
  items: Item[]
  programme: Programme
  profile: Profile
  term: string
  onClose: () => void
  onPick: (item: Item) => void
  sample: boolean
}) {
  const { course: c, section: s } = item
  const status = assess(s, profile, programme)
  const yearBlock = yearRestriction(
    programme.courses.find((q) => q.code === c.code),
    term,
    profile.cohort,
  )
  const chosen = items.some((x) => x.section.crn === s.crn),
    old = replacement(items, item),
    req = programme.courses.find((x) => x.code === c.code)
  return (
    <Modal
      onClose={onClose}
      title={c.code + ' · ' + s.label}
      subtitle={c.title}
      footer={
        <>
          <External href={courseURL(c.code, termYear(term))}>校方课程页</External>
          <button
            disabled={!chosen && (!!status.blocked.length || !!yearBlock || !!otherIssue)}
            className={chosen && !sample ? 'danger soft' : 'primary'}
            onClick={() => onPick(item)}
          >
            {sample
              ? '使用示例试排'
              : chosen
                ? '从课表移除'
                : otherIssue
                  ? otherIssue.short
                  : yearBlock
                    ? '年级受限'
                    : old
                      ? '换到 ' + s.label
                      : '加入课表'}
          </button>
        </>
      }
    >
      <div className="detail-stats">
        <span>
          CRN<b>{s.crn}</b>
        </span>
        <span>
          学分<b>{s.credits ?? '未知'}</b>
        </span>
        <span>
          余位 / 容量<b>{seats(s).replace('余 ', '')}</b>
        </span>
        <span>
          网选<b>{s.web === 'Y' ? '支持' : s.web === 'N' ? '不支持' : '待核对'}</b>
        </span>
      </div>
      {s.meetings.map((m, i) => (
        <div className="meeting-info soft-box" key={i}>
          <div className="row">
            <Clock3 size={16} />
            <b>{meetingLabel(m)}</b>
          </div>
          <div className="row">
            <MapPin size={16} />
            {m.room || '地点待定'}
            {m.instructor && <span> · {m.instructor}</span>}
          </div>
          <p>
            {m.from ? m.from + ' 至 ' + m.to : '教学日期待定'}
            {s.medium ? ' · ' + s.medium : ''}
          </p>
          {calendarNote(m) && <p>{calendarNote(m)}</p>}
        </div>
      ))}
      <div className="detail-list">
        <p>
          <b>班次信息</b>
          {[
            s.campus,
            s.level ? '层级 ' + s.level : '',
            s.waitlist === 'N' ? '无候补' : s.waitlist ? '候补余位 ' + s.waitlist : '',
          ]
            .filter(Boolean)
            .join(' · ') || '暂未提供'}
        </p>
        {req && (
          <p>
            <b>培养方案</b>
            <span className={'kind group-' + courseGroup(req, profile).tone}>
              {courseGroup(req, profile).label}
            </span>{' '}
            {req.groups.join(' / ')}
          </p>
        )}
        {otherIssue && <div className="notice">{otherIssue.message}</div>}
        {yearBlock && <div className="notice">{yearBlock}</div>}
        {sameTermLimits(programme, c.code).length > 0 && (
          <p>
            <b>同学期限制</b>按本届培养方案，不可与 {sameTermLimits(programme, c.code).join('、')}{' '}
            同期修读。
          </p>
        )}
        {req?.remarks?.length ? (
          <p>
            <b>校方备注</b>
            {req.remarks.join(' / ')}
          </p>
        ) : null}
        {req?.credits && s.credits && req.credits !== s.credits ? (
          <p>
            <b>学分口径</b>培养方案为 {req.credits} 学分，本学期班次按 {s.credits}{' '}
            学分计算。跨期安排请核对院系要求。
          </p>
        ) : null}
        {hasReq(c.prereq) && (
          <p>
            <b>先修或建议先读</b>
            {c.prereq}
          </p>
        )}
        {hasReq(c.exclusive) && (
          <p>
            <b>互斥课程</b>
            {c.exclusive}
          </p>
        )}
        {s.notes.length > 0 && (
          <p>
            <b>注册限制</b>
            {s.notes.join('；')}
          </p>
        )}
        {[...status.blocked, ...status.checks].map((n) => (
          <div key={n} className="notice">
            <TriangleAlert size={14} /> {n}
          </div>
        ))}
        {!req && !sample && <p className="warning">本届培养方案未列明，请核对学位学分。</p>}
        <p className="tiny secondary">
          {s.source ? '本机导入' : 'AIMS 快照'} · {s.asOf ? s.asOf + ' 香港时间' : '采集时间未知'}
          。余位会变化，正式注册以 AIMS 为准。
        </p>
      </div>
    </Modal>
  )
}
