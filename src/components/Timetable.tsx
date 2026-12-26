import { useMemo, useState } from 'react'
import {
  AlarmClock,
  Check,
  ChevronRight,
  CalendarDays,
  Download,
  List,
  MapPin,
  Save,
  Trash2,
  X,
  Clock3,
  TriangleAlert,
  ArrowRight,
} from 'lucide-react'
import { dayKeys, dayNames, type Item, type Programme } from '../domain/model'
import { arrange, type Block } from '../domain/layout'
import { clock, meetingLabel, isScheduled, happens, prettyDate, shiftDate, weekLabel } from '../domain/time'
import { closures } from '../domain/academicCalendar'
import { colourIndex, totals } from '../domain/planner'
import { Empty, Select, Tag } from './common'
type Props = {
  items: Item[]
  preview?: Item
  programme: Programme
  sample: boolean
  weeks: string[]
  week: string
  setWeek: (s: string) => void
  onShow: (item: Item) => void
  onRemove: (item: Item) => void
  onExport: () => void
  onFinish: () => void
  onClear: () => void
  onExplore: () => void
}
function cardTitle(block: Block) {
  const {
    item: { course, section },
    meetings,
  } = block
  return [
    course.code + ' ' + section.label + ' · ' + course.title,
    ...meetings.map((m) =>
      [meetingLabel(m), m.room, m.instructor, m.from && m.from + ' – ' + m.to].filter(Boolean).join(' · '),
    ),
  ].join('\n')
}
function Grid({
  items,
  preview,
  week,
  onShow,
  clashed,
}: {
  items: Item[]
  preview?: Item
  week: string
  onShow: (item: Item) => void
  clashed: Set<string>
}) {
  const blocks = useMemo(() => arrange(items, week, preview), [items, week, preview])
  const start = Math.min(9, ...blocks.map((b) => Math.floor(b.start / 60)))
  const end = Math.max(22, ...blocks.map((b) => Math.ceil(b.end / 60)))
  const hours = end - start
  const cols = blocks.some((b) => b.day === 6) ? 7 : 6
  const hourArray = Array.from({ length: hours + 1 }, (_, i) => start + i)
  return (
    <div className="calendar" style={{ '--days': cols, '--hours': hours } as React.CSSProperties}>
      <div className="day-row">
        <span className="day-corner">
          <Clock3 size={15} />
        </span>
        {dayNames.slice(0, cols).map((day, i) => (
          <div className={i > 4 ? 'weekend' : ''} key={day}>
            {day}
            {week && (
              <span title={closures[shiftDate(week, i)]}>
                {prettyDate(shiftDate(week, i))}
                {closures[shiftDate(week, i)] ? ' 休' : ''}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="matrix">
        <div className="hour-col">
          {hourArray.map((h, i) => (
            <span key={h} style={{ top: (100 * i) / hours + '%' }}>
              {clock(h * 60)}
            </span>
          ))}
        </div>
        <div className="grid-body">
          <div className="rules" aria-hidden="true">
            {hourArray.map((n, i) => (
              <span key={n} style={{ top: (100 * i) / hours + '%' }} />
            ))}
          </div>
          {dayKeys
            .slice(0, cols)
            .split('')
            .map((d, i) => (
              <div key={d} className={'date-col ' + (i >= 5 ? 'weekend' : '')}>
                {blocks
                  .filter((b) => b.day === i)
                  .map((b, idx) => {
                    const { section: s, course: c } = b.item,
                      clash = clashed.has(s.crn)
                    const dur = b.end - b.start,
                      short = dur < 95,
                      compact = dur < 145
                    const room = [...new Set(b.meetings.map((m) => m.room).filter(Boolean))].join(' / ')
                    return (
                      <button
                        type="button"
                        key={s.crn + '-' + idx + '-' + b.start}
                        className={`block hue-${colourIndex(c.code)}${short ? ' short' : ''}${compact ? ' compact' : ''}${b.columns > 1 ? ' crowded' : ''}${b.preview ? ' preview' : ''}${clash ? ' clash' : ''}`}
                        style={{
                          left: `calc(${(100 * b.column) / b.columns}% + 3px)`,
                          width: `calc(${100 / b.columns}% - 6px)`,
                          top: `calc(${((b.start - start * 60) * 100) / (hours * 60)}% + 2px)`,
                          height: `calc(${(dur * 100) / (hours * 60)}% - 3px)`,
                        }}
                        title={cardTitle(b)}
                        aria-description={dayNames[i] + ' · ' + cardTitle(b)}
                        onClick={() => onShow(b.item)}
                      >
                        <strong className={c.code.length > 6 ? 'long-code' : ''}>
                          {c.code.match(/^[A-Z]+/)?.[0]}
                          <wbr />
                          {c.code.replace(/^[A-Z]+/, '')}
                        </strong>
                        <span className="block-label">
                          {s.label}
                          {clash ? ' · 冲突' : ''}
                        </span>
                        <span className="block-time">
                          {clock(b.start)}–{clock(b.end)}
                        </span>
                        {room && (
                          <span className="block-location">
                            <MapPin size={11} />
                            {room}
                          </span>
                        )}
                      </button>
                    )
                  })}
              </div>
            ))}
        </div>
        {!blocks.length && (
          <div className="grid-empty">
            <div className="empty-cal">
              <CalendarDays size={29} />
            </div>
            <b>{items.length ? (week ? '本周没有已排时段' : '已选班次的时间待定') : '还没有安排课程'}</b>
            <span>{items.length ? '切换到列表查看全部班次' : '从课程库展开课程，选择合适的班次'}</span>
          </div>
        )}
      </div>
    </div>
  )
}
function Agenda({
  items,
  onShow,
  onRemove,
  week,
  sample,
}: {
  items: Item[]
  onShow: (item: Item) => void
  onRemove: (item: Item) => void
  week: string
  sample: boolean
}) {
  const groups = [...dayKeys, '?']
    .map((day, i) => {
      const rows = items
        .flatMap((item) =>
          item.section.meetings
            .filter((m) =>
              day === '?'
                ? !isScheduled(m) &&
                  (!week || ((!m.from || m.from <= shiftDate(week, 6)) && (!m.to || m.to >= week)))
                : isScheduled(m) && happens(m, day, week),
            )
            .map((m) => ({ item, m })),
        )
        .sort((a, b) => a.m.start.localeCompare(b.m.start))
      return { day: dayNames[i] || '时间待定', rows }
    })
    .filter((g) => g.rows.length)
  return (
    <div className="agenda">
      {!groups.length && (
        <Empty>
          <b>{items.length ? '本周没有课程' : '还没有安排课程'}</b>
          <span>选择班次后会在此按时间排列。</span>
        </Empty>
      )}
      {groups.map((g) => (
        <section key={g.day}>
          <h3>{g.day}</h3>
          {g.rows.map(({ item, m }, idx) => (
            <div
              key={item.section.crn + '-' + idx}
              className={'agenda-row hue-' + colourIndex(item.course.code)}
            >
              <button className="agenda-data" onClick={() => onShow(item)}>
                <span className="agenda-clock">{m.start ? m.start + '–' + m.end : '待定'}</span>
                <span>
                  <b>
                    {item.course.code} · {item.section.label}
                  </b>
                  <span className="agenda-title">{item.course.title}</span>
                  <small>
                    {[
                      m.room,
                      m.instructor,
                      m.from ? prettyDate(m.from) + '–' + prettyDate(m.to) : '',
                      'CRN ' + item.section.crn,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
              {!sample && (
                <button
                  className="minibtn"
                  aria-label={'移除 ' + item.course.code + ' ' + item.section.label}
                  onClick={() => onRemove(item)}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
export function Timetable(p: Props) {
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const info = totals(p.items)
  const clashIds = new Set(info.clashes.flatMap((v) => v.map((item) => item.section.crn)))
  const firstUnknown = p.items.find((x) => x.section.meetings.some((m) => !isScheduled(m)))
  return (
    <section aria-label="课表" className="panel glass timetable">
      <div className="panel-heading table-heading">
        <div className="heading-group">
          <h2>{p.sample ? '课表预览' : '我的课表'}</h2>
          {p.sample && <Tag tone="sample">{p.programme.id} 示例</Tag>}
          {!p.sample && p.weeks.length > 0 && (
            <Select
              label="查看教学周"
              value={p.week}
              onChange={p.setWeek}
              options={[['', '全部周次'], ...p.weeks.map((w) => [w, weekLabel(w)] as [string, string])]}
            />
          )}
        </div>
        <div className="row table-tools">
          <div role="group" aria-label="课表视图" className="mode">
            <button
              title="周视图"
              aria-label="周视图"
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
            >
              <CalendarDays size={17} />
              <span>周视图</span>
            </button>
            <button
              title="列表"
              aria-label="列表"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List size={18} />
              <span>列表</span>
            </button>
          </div>
          {!p.sample && (
            <button
              className="icon-btn clear-table"
              title="清空本学期"
              aria-label="清空本学期"
              onClick={p.onClear}
              disabled={!p.items.length}
            >
              <Trash2 size={17} />
            </button>
          )}
          <button
            className="icon-btn export-table"
            title="导出课表"
            aria-label="导出课表"
            onClick={p.onExport}
            disabled={!p.items.length}
          >
            <Download size={18} />
          </button>
        </div>
      </div>
      {view === 'grid' ? (
        <Grid items={p.items} week={p.week} preview={p.preview} onShow={p.onShow} clashed={clashIds} />
      ) : (
        <Agenda items={p.items} onRemove={p.onRemove} week={p.week} onShow={p.onShow} sample={p.sample} />
      )}
      {firstUnknown && view === 'grid' && (
        <button className="unknown-line" onClick={() => setView('list')}>
          <AlarmClock size={15} />
          {info.unscheduled} 个班次含待定时段，查看列表
          <ChevronRight size={15} />
        </button>
      )}
      <div className="table-footer">
        <div className="foot-summary">
          <div className="numbers">
            <strong>{info.courses}</strong> 门课
            <i />
            <strong>{info.credits}</strong> 学分{info.unknown ? ' +' : ''}
          </div>
          {info.clashes.length ? (
            <button onClick={p.onFinish} className="warning status-badge">
              <TriangleAlert size={15} />
              {info.clashes.length} 处冲突
            </button>
          ) : p.items.length > 0 ? (
            <span className="status-badge success">
              <Check size={14} strokeWidth={2.5} />
              {info.unscheduled ? '已知时段无冲突' : '时间无冲突'}
            </span>
          ) : (
            <span className="secondary tiny">草稿自动保存</span>
          )}
        </div>
        {p.sample ? (
          <button className="primary start" onClick={p.onExplore}>
            用示例试排
            <ArrowRight size={17} />
          </button>
        ) : (
          <button disabled={!p.items.length} className="primary finish" onClick={p.onFinish}>
            <Save size={17} />
            保存方案
          </button>
        )}
      </div>
    </section>
  )
}
