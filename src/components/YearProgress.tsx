import { useMemo } from 'react'
import { ArrowUpRight, Check, ChevronRight, CircleAlert, GraduationCap } from 'lucide-react'
import type { Item, Programme } from '../domain/model'
import { annualSummary, goalName, type Goal } from '../domain/annual'
import { wholeYearIssues, type YearCheck } from '../domain/academicSelection'
import { termName, termCodes, termYear } from '../domain/model'
import { totals } from '../domain/planner'

type Props = {
  programme: Programme
  items: Item[]
  yearCheck: YearCheck
  term: string
  sample: boolean
  ready: boolean
  stale: boolean
  onDetails: () => void
  onRequirements: () => void
  onGroup: (tab: string) => void
  onJump: (term: string) => void
}
const format = (value: number) => String(Math.round(value * 100) / 100)
const tabOf = (g: Goal) =>
  g.name === '核心选修'
    ? '核心选修'
    : g.tone === 'ai' || g.tone === 'business'
      ? g.tone
      : g.tone === 'core'
        ? '核心'
        : g.tone === 'elective'
          ? '选修'
          : ''
function Meter({ g, sample, onClick }: { g: Goal; sample: boolean; onClick: () => void }) {
  const label = goalName(g.name)
  const complete = g.amount >= g.target
  const amount = format(g.amount),
    target = format(g.target)
  const left = format(g.target - g.amount)
  const status = complete ? '已达标' : '还差 ' + left + ' 学分'
  const title =
    label +
    '　' +
    amount +
    ' / ' +
    target +
    ' 学分，' +
    status +
    (g.amount > g.target ? '。超出部分不抵扣其他组。' : '')
  const body = (
    <>
      <span className="credit-line">
        <span className="credit-label">{label}</span>
        <span className={'credit-rest' + (complete ? ' complete' : '')}>
          {complete ? (
            <>
              <Check size={13} strokeWidth={2.7} />
              <span>已达标</span>
            </>
          ) : (
            <>
              差 {left}
              <span> 学分</span>
            </>
          )}
        </span>
      </span>
      <span className="credit-line credit-values">
        <span className="credit-fraction">
          <strong>{amount}</strong> / {target}
        </span>
        <span className="credit-track" aria-hidden="true">
          <span style={{ width: Math.min(100, (g.amount / g.target) * 100) + '%' }} />
        </span>
      </span>
    </>
  )
  return sample ? (
    <div className={'credit-part tone-' + g.tone} title={title} role="img" aria-label={title}>
      {body}
    </div>
  ) : (
    <button
      type="button"
      className={'credit-part tone-' + g.tone + (g.name === '核心选修' ? ' is-core-elective' : '')}
      onClick={onClick}
      title={title + ' · 查看课程'}
      aria-description={'筛选本学期的' + label + '课程，' + status}
    >
      {body}
    </button>
  )
}
export function YearProgress({
  programme,
  items,
  yearCheck,
  term,
  sample,
  ready,
  stale,
  onDetails,
  onRequirements,
  onGroup,
  onJump,
}: Props) {
  const drafts = useMemo(
    () => [...(sample ? [] : yearCheck.terms), { term, items, missing: stale ? 1 : 0 }],
    [sample, yearCheck, items, term, stale],
  )
  const info = useMemo(() => annualSummary(programme, drafts), [programme, drafts])
  const conflicts = useMemo(
    () =>
      !sample &&
      (wholeYearIssues(drafts).length > 0 || drafts.some((d) => totals(d.items).clashes.length > 0)),
    [drafts, sample],
  )
  const incomplete = stale || (!sample && yearCheck.missing.length > 0) || info.unknown.length > 0
  const groups = info.groups
  const expected = info.target
  const noPool = programme.courses.length === 0
  const count = noPool ? info.credits : info.counted
  const ratio = expected && !noPool ? Math.min(1, count / expected) : 0
  const isExact = !!groups.length && !!expected
  const met = isExact && info.remaining === 0 && !conflicts && !incomplete
  const amber = conflicts || incomplete
  const status = conflicts
    ? '有选课冲突'
    : incomplete
      ? '部分学分待核'
      : noPool
        ? '要求待公布'
        : !expected
          ? '依方向核对'
          : met
            ? '分组学分已达标'
            : info.remaining === 0
              ? '总量已够，分组待核'
              : '还差 ' + format(info.remaining ?? 0) + ' 学分'
  const summaryLabel = sample ? programme.id + ' 示例' : '学年学分'
  const text =
    summaryLabel +
    '，' +
    format(count) +
    (expected && !noPool ? ' / ' + format(expected) : '') +
    ' 学分，' +
    status
  const summary = (
    <>
      <span className="credit-ring" aria-hidden="true">
        <svg viewBox="0 0 48 48" fill="none">
          <circle className="ring-base" cx="24" cy="24" r="20.5" />
          <circle
            className="ring-fill"
            cx="24"
            cy="24"
            r="20.5"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - ratio * 100}
            opacity={ratio ? 1 : 0}
          />
        </svg>
        {met ? (
          <Check size={21} strokeWidth={3} />
        ) : !expected || noPool ? (
          <GraduationCap size={20} />
        ) : (
          <span>{Math.floor(ratio * 100)}%</span>
        )}
      </span>
      <span className="credit-intro">
        <span className="credit-title">
          {summaryLabel}
          {!sample && <ChevronRight size={14} />}
        </span>
        <span className="credit-amount">
          <strong>{format(count)}</strong>
          {!!expected && !noPool && <> / {format(expected)}</>} 学分
        </span>
      </span>
      <span className={'credit-shortfall' + (met ? ' is-met' : amber ? ' has-warning' : '')}>{status}</span>
    </>
  )
  if (!ready)
    return (
      <div className="credit-strip glass is-pending" role="status">
        正在读取学年进度…
      </div>
    )
  return (
    <section
      className={
        'credit-strip glass' +
        (sample ? ' is-example' : '') +
        (!groups.length ? ' by-term' : '') +
        (met ? ' achieved' : '')
      }
      aria-label={sample ? '学分进度示例' : '学年学分进度'}
    >
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {text}
        {groups.map((g) => '，' + goalName(g.name) + ' ' + g.amount + ' / ' + g.target).join('')}
      </span>
      {sample ? (
        <div
          className="credit-summary"
          title={'此处仅演示 ' + programme.id + '，选择专业后按你的三个学期草稿计算'}
        >
          {summary}
        </div>
      ) : (
        <button
          type="button"
          className="credit-summary"
          aria-description="查看学年安排，核对三学期选课明细"
          onClick={onDetails}
          title="查看 A、B 和暑期的学年安排"
        >
          {summary}
        </button>
      )}
      {groups.length > 0 ? (
        <div className="credit-meters" style={{ '--goals': groups.length } as React.CSSProperties}>
          {groups.map((g) => (
            <Meter
              g={g}
              sample={sample}
              key={g.group}
              onClick={() => (tabOf(g) ? onGroup(tabOf(g)) : onRequirements())}
            />
          ))}
        </div>
      ) : (
        <div className="credit-breakdown">
          <div className="credit-by-term">
            {termCodes(termYear(term)).map((t) => {
              const d = drafts.find((v) => v.term === t)
              return (
                <button
                  type="button"
                  key={t}
                  onClick={() => onJump(t)}
                  aria-description={'切换到' + termName(t)}
                >
                  <span>{termName(t)}</span>
                  <strong>
                    {d?.missing ? '待核' : format(totals(d?.items ?? []).credits)}
                    <small> 学分</small>
                  </strong>
                </button>
              )
            })}
          </div>
          <button type="button" className="requirements-link" onClick={onRequirements}>
            {noPool ? '培养方案待公布' : '核对分组要求'}
            <ArrowUpRight size={14} />
          </button>
        </div>
      )}
      {!sample && ((!noPool && info.credits > info.counted) || amber) && (
        <div className="credit-caveat">
          <CircleAlert size={13} />
          <span>
            {amber ? '请先核对冲突或缺失信息。' : ''}
            {!noPool && info.credits > info.counted
              ? '已排 ' +
                format(info.credits) +
                ' 学分，' +
                (info.outside.length ? '目录外课程' : '超额学分') +
                '不抵扣其他要求。'
              : ''}
          </span>
          <button onClick={onDetails}>查看明细</button>
        </div>
      )}
    </section>
  )
}
