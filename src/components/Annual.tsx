import { useEffect, useState } from 'react'
import { ArrowRight, Download, FileSpreadsheet, CalendarPlus } from 'lucide-react'
import type { LocalData, Programme, Plan } from '../domain/model'
import { termCodes, termName, termYear, yearString, identity, termFull } from '../domain/model'
import { loadSemester, type Directory } from '../domain/storage'
import { pickItems, sectionMap, totals } from '../domain/planner'
import { wholeYearIssues } from '../domain/academicSelection'
import { annualSummary, goalName } from '../domain/annual'
import { saveAnnual, saveAnnualCSV, saveAnnualCalendar } from '../domain/export'
import { Loading, Modal, Tag } from './common'
type Props = {
  programme: Programme
  state: LocalData
  directory: Directory
  onClose: () => void
  onJump: (term: string) => void
}
type YearLine = { plan: Plan; missing: number }
export function Annual({ programme, state, directory, onClose, onJump }: Props) {
  const [rows, setRows] = useState<YearLine[]>()
  const [err, setErr] = useState(''),
    [exportMsg, setMsg] = useState('')
  const year = termYear(state.term)
  useEffect(() => {
    const control = new AbortController()
    Promise.all(
      termCodes(year).map(async (term) => {
        const key = identity(state.profile, term),
          crns = state.drafts[key] || []
        const snapshot = crns.length
          ? await loadSemester(programme, term, false, directory, state.imports, control.signal)
          : undefined
        const items = snapshot ? pickItems(sectionMap(snapshot.schedule), crns) : []
        return {
          plan: {
            name: programme.name + ' · ' + termFull(term),
            profile: state.profile,
            term,
            crns,
            items,
            id: key,
            updated: '',
          },
          missing: crns.length - items.length,
        }
      }),
    )
      .then((r) => {
        if (!control.signal.aborted) setRows(r)
      })
      .catch(() => {
        if (!control.signal.aborted) setErr('暂时无法读取其他学期，请稍后重试。')
      })
    return () => control.abort()
  }, [programme, state, directory, year])
  const plans = rows?.map((r) => r.plan).filter((p) => p.items.length) ?? []
  const info = annualSummary(programme, plans)
  const missing = rows?.some((r) => r.missing > 0)
  const issues = wholeYearIssues(
    (rows || []).map(({ plan, missing }) => ({ term: plan.term, items: plan.items, missing })),
  )
  const busy = !info.distinct || !!missing || !!issues.length
  const execute = async (fn: () => unknown) => {
    try {
      const msg = await fn()
      setMsg(typeof msg === 'string' ? msg : '已生成学年文件。')
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  return (
    <Modal
      title="学年安排"
      wide
      subtitle={programme.name + ' · ' + yearString(year) + ' 学年各学期草稿'}
      onClose={onClose}
      footer={
        <div className="year-tools row wrap">
          <button className="soft" disabled={busy} onClick={() => execute(() => saveAnnualCSV(plans))}>
            <FileSpreadsheet size={16} />
            明细表
          </button>
          <button className="soft" disabled={busy} onClick={() => execute(() => saveAnnualCalendar(plans))}>
            <CalendarPlus size={16} />
            日历
          </button>
          <button className="primary" disabled={busy} onClick={() => execute(() => saveAnnual(plans))}>
            <Download size={16} />
            学年长图
          </button>
        </div>
      }
    >
      {err ? (
        <p role="alert" className="notice red">
          {err}
        </p>
      ) : !rows ? (
        <Loading />
      ) : (
        <>
          <div className="year-intro">
            <b>{info.distinct} 个课号</b>
            <span>学年去重合计 {info.credits} 学分</span>
          </div>
          {info.groups.length > 0 && (
            <div className="goal-grid">
              {info.groups.map((g) => (
                <div
                  key={g.name}
                  className={'tone-' + g.tone + (g.name === '核心选修' ? ' is-core-elective' : '')}
                  title={g.group}
                >
                  <span>{goalName(g.name)}</span>
                  <b>
                    {g.amount} / {g.target}
                  </b>
                  <progress
                    value={Math.min(g.amount, g.target)}
                    max={g.target}
                    aria-label={goalName(g.name) + '规划学分'}
                  />
                </div>
              ))}
            </div>
          )}
          {!!info.target && info.credits > info.counted && (
            <p className="small secondary">
              主页按培养方案计入 {info.counted} 学分。目录外课程和超出组别要求的部分不补足其他组。
            </p>
          )}
          {issues.length > 0 && (
            <div className="notice red" role="alert">
              <b>请先处理跨学期冲突</b>
              {issues.map((message) => (
                <p key={message}>{message}</p>
              ))}
              <p>旧草稿已保留。点击下方学期调整后即可导出，重复课号只计一次。</p>
            </div>
          )}
          {info.outside.length > 0 && (
            <p className="notice">{info.outside.join('、')} 不在本届目录里，未计入分组进度。</p>
          )}
          {rows.map(({ plan, missing }) => {
            const status = totals(plan.items)
            return (
              <section className="term-line" key={plan.term}>
                <button className="row spread" onClick={() => onJump(plan.term)}>
                  <b>{termName(plan.term)}</b>
                  <span>
                    {status.courses} 门课　{status.credits} 学分 <ArrowRight size={15} />
                  </span>
                </button>
                {missing > 0 && (
                  <p className="warning small">未重新匹配到 {missing} 个班次，请回到该学期核对后再导出。</p>
                )}
                {!!status.clashes.length && <Tag tone="red">{status.clashes.length} 处冲突</Tag>}
                {!!status.unscheduled && <Tag tone="orange">{status.unscheduled} 个班次含待定时段</Tag>}
                <div className="row wrap">
                  {plan.items.map((i) => (
                    <Tag key={i.section.crn} tone={info.repeated.includes(i.course.code) ? 'red' : ''}>
                      {i.course.code} {i.section.label}
                    </Tag>
                  ))}
                </div>
              </section>
            )
          })}
          <p className="secondary small">
            只汇总当前专业、分流和学年下的草稿。学分按班次计算，未核实豁免、毕业资格或选课优先级。日历只含日期与时间均明确的时段。2026/27
            学年跨度达 15 天的班次默认跳过校历假期，短期班和调课请另行核对。
          </p>
          {exportMsg && (
            <p role="status" className="notice info">
              {exportMsg}
            </p>
          )}
        </>
      )}
    </Modal>
  )
}
