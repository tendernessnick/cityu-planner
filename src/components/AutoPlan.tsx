import { useMemo, useState } from 'react'
import { ArrowLeft, Check, Shuffle, CalendarCheck2, ChevronRight } from 'lucide-react'
import type { Item, Profile, Programme, Schedule } from '../domain/model'
import { makeCandidates, totals, yearRestriction } from '../domain/planner'
import { clock, meetingLabel } from '../domain/time'
import { known, suggest, defaultLimits, type Limits, type Preference } from '../domain/suggest'
import { Modal, Segments, Tag } from './common'
import type { YearCheck } from '../domain/academicSelection'
import { courseGroup } from '../domain/courseGroups'
import { catalogueConflict } from '../domain/catalogueRules'
type Props = {
  yearCheck: YearCheck
  schedule: Schedule
  profile: Profile
  programme: Programme
  items: Item[]
  onClose: () => void
  onApply: (items: Item[]) => void
}
export function AutoPlan({ yearCheck, items, schedule, profile, programme, onClose, onApply }: Props) {
  const [limits, setLimits] = useState<Limits>(defaultLimits)
  const allChoices = useMemo(
    () => makeCandidates(schedule, profile, programme, true).filter((c) => c.sections.length),
    [schedule, profile, programme],
  )
  const choices = useMemo(
    () =>
      allChoices
        .map((c) => ({ ...c, sections: c.sections.filter((s) => !yearCheck.issues.has(s.crn)) }))
        .filter((c) => c.sections.length && !yearRestriction(c.requirement, schedule.term, profile.cohort)),
    [allChoices, yearCheck, schedule.term, profile.cohort],
  )
  const blocked = allChoices.filter((c) => yearCheck.byCode.has(c.course.code))
  const [codes, choose] = useState([
    ...new Set(
      items
        .filter((i) => known(i) && choices.some((c) => c.course.code === i.course.code))
        .map((i) => i.course.code),
    ),
  ])
  const [chosen, setChosen] = useState(0)
  const [res, setRes] = useState<ReturnType<typeof suggest>>()
  const showing = res && res.plans.length > 0
  const pinned = items.filter((i) => !known(i))
  const select = (id: string) => {
    choose((c) => (c.includes(id) ? c.filter((k) => k !== id) : [...c, id]))
    setRes(undefined)
  }
  const run = () => {
    setChosen(0)
    const error = catalogueConflict(programme, [...codes, ...pinned.map((i) => i.course.code)])
    if (error) {
      setRes({ plans: [], error, limited: false, inspected: 0 })
      return
    }
    setRes(suggest(choices, codes, items, limits))
  }
  function filter(key: keyof Limits, value: boolean | Preference) {
    setLimits({ ...limits, [key]: value })
    setRes(undefined)
  }
  return (
    <Modal
      title="自动排班"
      subtitle={
        showing
          ? '以下组合没有已知时间冲突。点击一组查看班次。'
          : '选择想修的课程，在符合专业条件的班次中试排。'
      }
      wide
      onClose={onClose}
      footer={
        showing ? (
          <>
            <button className="soft" onClick={() => setRes(undefined)}>
              <ArrowLeft size={16} />
              调整条件
            </button>
            <button className="primary" onClick={() => onApply(res.plans[chosen].items)}>
              <Check size={16} />
              应用到草稿
            </button>
          </>
        ) : (
          <>
            <span className="small secondary">已勾选 {codes.length} 门</span>
            <button disabled={!codes.length} className="primary" onClick={run}>
              <Shuffle size={16} />
              比较排法
            </button>
          </>
        )
      }
    >
      {showing ? (
        <div className="suggestions">
          {res.plans.map((s, i) => (
            <div className={'suggestion ' + (chosen === i ? 'active' : '')} key={i}>
              <button aria-expanded={i === chosen} onClick={() => setChosen(i)} className="row spread">
                <CalendarCheck2 size={20} />
                <span>
                  <b>
                    组合 {i + 1}　每周 {s.days} 天
                  </b>
                  <small>
                    {totals(s.items).credits} 学分　最早 {clock(s.first)} 开始，最晚 {clock(s.last)} 结束
                  </small>
                </span>
                {chosen === i ? <Check size={19} /> : <ChevronRight size={18} />}
              </button>
              {chosen === i && (
                <div className="auto-items">
                  {s.items.map((v) => (
                    <div key={v.section.crn}>
                      <b>
                        {v.course.code}　{v.section.label}
                      </b>
                      <span>{v.section.meetings.map(meetingLabel).join(' / ')}</span>
                      <small>
                        余 {v.section.available ?? '—'} / {v.section.capacity ?? '—'}
                      </small>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          <p className="notice info">
            应用会替换当前草稿中的定时主课，保留已选配套班和时间待定的课程。撤销可恢复原草稿。已存方案不受影响。
          </p>
          {res.limited && <p className="small secondary">可选组合较多，当前展示本轮找到的可行排法。</p>}
        </div>
      ) : (
        <>
          <Segments
            label="排班偏好"
            className="filter-seg"
            value={limits.prefer}
            onChange={(v) => filter('prefer', v)}
            options={[
              ['compact', '少去学校'],
              ['morning', '晚点上课'],
              ['evening', '早点下课'],
            ]}
          />
          <div className="row wrap preference-row">
            {(
              [
                ['space', '只选有余位'],
                ['web', '只选可网选'],
                ['weekdays', '避开周末'],
              ] as const
            ).map(([k, n]) => (
              <label key={k} className="check-line">
                <input type="checkbox" checked={limits[k]} onChange={(e) => filter(k, e.target.checked)} />
                {n}
              </label>
            ))}
          </div>
          {res?.error && (
            <p role="alert" className="notice red">
              {res.error}
            </p>
          )}
          {pinned.length > 0 && (
            <p className="notice info">
              固定保留 {pinned.map((x) => x.course.code + ' ' + x.section.label).join('、')}
              。待定时间仍需人工核对。
            </p>
          )}
          {!!blocked.length && (
            <p className="notice info">
              已排除其他学期选过的 {blocked.map((c) => c.course.code).join('、')}。
            </p>
          )}
          {choices.map((c) => {
            const options = c.sections.filter((s) => known({ course: c.course, section: s }))
            const keep = pinned.some((x) => x.course.code === c.course.code && x.section.credits !== 0)
            return (
              <label
                key={c.course.code}
                className={'choice-check ' + (!options.length || keep ? 'disabled' : '')}
              >
                <input
                  type="checkbox"
                  disabled={!options.length || keep}
                  checked={codes.includes(c.course.code)}
                  onChange={() => select(c.course.code)}
                />
                <span>
                  <b>{c.course.code}</b>{' '}
                  {c.requirement && (
                    <span className={'kind group-' + courseGroup(c.requirement, profile).tone}>
                      {courseGroup(c.requirement, profile).label}
                    </span>
                  )}
                  {!c.requirement && <Tag tone="orange">目录外</Tag>}
                  <small>{c.course.title}</small>
                </span>
                <span>{keep ? '已保留' : !options.length ? '需手动排' : options.length + ' 个班'}</span>
              </label>
            )
          })}
          <p className="small secondary">
            按已知时段试排主课，最多比较三组。部分课程还要选辅导班或实验班，请按 AIMS
            的配套规则手动补选。时间相同的班次优先保留已选班，其次参考余位。
          </p>
        </>
      )}
    </Modal>
  )
}
