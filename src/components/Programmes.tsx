import { useMemo, useState } from 'react'
import {
  Search,
  ChevronRight,
  X,
  SlidersHorizontal,
  BrainCircuit,
  ChartNoAxesColumn,
  Landmark,
  Cpu,
  Globe2,
  Scale,
  FlaskConical,
  HeartPulse,
  Palette,
  Atom,
  Leaf,
  BookOpen,
  Building2,
  ArrowLeft,
  Plus,
} from 'lucide-react'
import type { Programme, Profile } from '../domain/model'
import { yearString } from '../domain/model'
import { progMatches } from '../domain/planner'
import { Empty, Modal, Select, SummaryName, External } from './common'
const startOrder = [
  'MSAIB',
  'MSDS1',
  'MSF',
  'MSCS3',
  'MACNM',
  'MSAI',
  'MSCBDA2',
  'MSCBDA3',
  'MSEC4',
  'MAIA',
  'MSBISA',
  'MSFE',
  'MSMKT1',
]
function schoolIcon(p: Programme) {
  if (['MSAIB', 'MSAI', 'P85', 'P75'].includes(p.id)) return BrainCircuit
  if (/数据|统计|分析/.test(p.name)) return ChartNoAxesColumn
  if (/金融|会计|经济/.test(p.name)) return Landmark
  if (/计算机|工学|工程|电子|资讯|网络/.test(p.name)) return Cpu
  if (/法律|法学|仲裁/.test(p.name)) return Scale
  if (/生物|医学|健康/.test(p.name)) return HeartPulse
  if (/化学|物理/.test(p.name)) return FlaskConical
  if (/传播|媒体/.test(p.name)) return Palette
  if (/语言|中文|英文/.test(p.name)) return BookOpen
  if (/传媒|国际|社会/.test(p.name)) return Globe2
  if (/能源/.test(p.name)) return Leaf
  if (/管理|商贸/.test(p.name)) return Building2
  return Atom
}
export function ProgrammeList({
  programmes,
  year,
  onSelect,
  onCustom,
  initialQuery = '',
  selected,
  autoFocus = false,
}: {
  programmes: Programme[]
  year: number
  onSelect: (p: Programme) => void
  onCustom: () => void
  initialQuery?: string
  selected?: string
  autoFocus?: boolean
}) {
  const [q, setQ] = useState(initialQuery),
    [school, setSchool] = useState('')
  const [filters, setFilters] = useState(false)
  const choices = useMemo(
    () =>
      programmes
        .filter((p) => p.cohort === year && p.type === 'taught')
        .sort((a, b) => {
          const rank = (p: Programme) => {
            const i = startOrder.indexOf(p.id)
            return i < 0 ? 1000 : i
          }
          return rank(a) - rank(b)
        }),
    [programmes, year],
  )
  const schools = [...new Set(choices.map((p) => p.school))].filter(Boolean)
  const announced = !!choices.length && choices.every((p) => p.note?.includes('招生项目'))
  const list = choices.filter((p) => progMatches(p, q) && (!school || school === p.school))
  return (
    <div className="picker sidebar-content">
      <div className="panel-heading">
        <h2>
          {!announced ? '授课型硕士' : '招生项目'}
          <span className="count">{list.length}</span>
        </h2>
        <button
          className={'text-btn ' + (filters || school ? 'accent' : '')}
          onClick={() => setFilters(!filters)}
          aria-expanded={filters}
        >
          <SlidersHorizontal size={16} />
          {school || '筛选'}
        </button>
      </div>
      <div className="input-wrap">
        <Search size={18} />
        <input
          data-autofocus={autoFocus ? 'true' : undefined}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索中文、英文名称或专业代码"
          aria-label="搜索专业"
        />
        {q && (
          <button className="minibtn" aria-label="清除专业搜索" onClick={() => setQ('')}>
            <X size={15} />
          </button>
        )}
      </div>
      {filters && (
        <div className="filter-area">
          <Select
            label="筛选学院"
            value={school}
            options={[['', '所有学院'], ...schools.map((s) => [s, s] as [string, string])]}
            onChange={setSchool}
          />
          <button
            className="text-btn"
            onClick={() => {
              setSchool('')
              setFilters(false)
            }}
          >
            重置
          </button>
        </div>
      )}
      {announced && <p className="tiny note-line">仅供查询招生项目，开课信息以当届目录为准。</p>}
      <div className="side-scroll" key={q + school + year}>
        {list.map((p) => {
          const Icon = schoolIcon(p)
          const tone =
            ([
              BrainCircuit,
              ChartNoAxesColumn,
              Landmark,
              Cpu,
              Palette,
              HeartPulse,
              BookOpen,
              Atom,
              Globe2,
              Scale,
              Leaf,
              FlaskConical,
              Building2,
            ].indexOf(Icon) +
              8) %
            8
          return (
            <button
              key={p.id}
              className={'programme-row ' + (selected === p.id ? 'active' : '')}
              onClick={() => onSelect(p)}
              title={p.title + ' · ' + p.unit}
            >
              <span className={'discipline hue-' + tone}>
                <Icon size={22} strokeWidth={1.8} />
              </span>
              <span className="prog-label">
                <strong>
                  <SummaryName p={p} />
                </strong>
                <small>
                  {p.id}
                  <span className="middot">·</span>
                  {p.school}
                </small>
              </span>
              <ChevronRight size={17} className="row-next" />
            </button>
          )
        })}
        {!list.length && (
          <Empty>
            <strong>没找到匹配的专业</strong>
            <span>可改用英文名、在读专业代码，或清除学院筛选。</span>
            <button
              className="text-btn accent"
              onClick={() => {
                setQ('')
                setSchool('')
              }}
            >
              清除筛选
            </button>
          </Empty>
        )}
        <button className="manual-row" onClick={onCustom}>
          <Plus size={16} />
          手动添加专业
        </button>
      </div>
    </div>
  )
}
type Props = {
  list: Programme[]
  profile: Profile
  streams?: string[]
  majors?: string[]
  years: number[]
  onChoose: (p: Programme, profile: Profile) => void
  onClose: () => void
  mode: 'choose' | 'edit' | 'new'
  initialYear: number
}
export function ProgrammeDialog({
  list,
  years,
  profile,
  streams = [],
  majors = [],
  onChoose,
  onClose,
  mode,
  initialYear,
}: Props) {
  const [year, setYear] = useState(initialYear)
  const editing = list.find((x) => x.id === profile.programme && x.cohort === profile.cohort)
  const [page, setPage] = useState(mode)
  const [p, setP] = useState<Programme | undefined>(mode === 'edit' ? editing : undefined)
  const [name, setName] = useState(''),
    [code, setCode] = useState('')
  const [reg, setReg] = useState(profile.registration),
    [stream, setStream] = useState(profile.stream),
    [major, setMajor] = useState(profile.major)
  const [error, setError] = useState('')
  function apply() {
    const id = code.toUpperCase().trim()
    const ok = /^[A-Z0-9][A-Z0-9/()_-]{0,28}$/
    if (page === 'new' && (!name.trim() || !ok.test(id))) {
      setError('请填写专业名称和有效代码，例如 MSAIB。')
      return
    }
    if (
      page === 'new' &&
      (/(?:^|\b)(?:MPhil|PhD|DBA|JD|PCLL|Doctor)(?:\b|$)|博士|哲[学學]硕士|哲學碩士/i.test(
        name + ' ' + id,
      ) ||
        /[\/_](?:M|P|C)$/i.test(id))
    ) {
      setError('这里只支持授课型硕士，请核对在读专业及代码。')
      return
    }
    if (page === 'new' && list.some((x) => x.cohort === year && x.id === id)) {
      setError('该代码已在目录中，请返回列表选择。')
      return
    }
    if (![reg, stream, major].every((x) => !x || ok.test(x.toUpperCase().trim()))) {
      setError('请按学校记录填写英文代码和数字。')
      return
    }
    const selected =
      page === 'new'
        ? {
            id,
            name: name.trim(),
            title: name.trim(),
            chinese: name.trim(),
            school: '个人添加',
            type: 'taught' as const,
            unit: '',
            url: '',
            credits: '',
            catalogue: '',
            cohort: year,
            courses: [],
          }
        : p!
    onChoose(selected, {
      programme: selected.id,
      cohort: selected.cohort,
      registration: page === 'new' ? id : reg.trim().toUpperCase() || selected.id,
      stream: stream.trim().toUpperCase(),
      major: major.trim().toUpperCase(),
    })
  }
  return (
    <Modal
      title={page === 'choose' ? '选择专业' : page === 'edit' ? '专业与分流' : '添加专业'}
      onClose={onClose}
      footer={
        page !== 'choose' ? (
          <>
            <button
              className="soft"
              onClick={() => {
                setPage('choose')
                setError('')
              }}
            >
              <ArrowLeft size={16} />
              返回列表
            </button>
            <button className="primary" onClick={apply}>
              使用此专业
            </button>
          </>
        ) : null
      }
    >
      {page !== 'edit' && (
        <div className="row spread">
          <b>入学学年</b>
          <Select
            label="入学学年"
            onChange={(s) => setYear(+s)}
            options={years.map((y) => [String(y), yearString(y)])}
            value={String(year)}
          />
        </div>
      )}
      {page === 'choose' ? (
        <ProgrammeList
          programmes={list}
          year={year}
          autoFocus
          onCustom={() => {
            setPage('new')
            setReg('')
            setStream('')
            setMajor('')
          }}
          onSelect={(next) => {
            if (mode === 'edit' && next.cohort === profile.cohort && next.id === profile.programme) {
              setP(next)
              setReg(profile.registration)
              setPage('edit')
            } else
              onChoose(next, {
                programme: next.id,
                cohort: next.cohort,
                registration: next.id,
                stream: '',
                major: '',
              })
          }}
          selected={profile.programme}
        />
      ) : (
        <div className="form-stack">
          {page === 'new' ? (
            <>
              <label>
                专业名称
                <input
                  data-autofocus
                  maxLength={90}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="按录取通知或在读记录填写"
                />
              </label>
              <label>
                在读专业代码
                <input
                  maxLength={29}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="例如 MSAIB"
                />
              </label>
              <p className="secondary small">仅添加授课型硕士专业。请按 AIMS 的 Programme 代码填写。</p>
            </>
          ) : (
            <>
              {p && (
                <div className="soft-box">
                  <b>
                    {p.name} · {p.id}
                  </b>
                  <p>{p.title}</p>
                  <p>{p.unit}</p>
                  {p.url && <External href={p.url}>查看校方资料</External>}
                </div>
              )}
              <label>
                注册专业代码（Programme）
                <input value={reg} maxLength={29} onChange={(e) => setReg(e.target.value.toUpperCase())} />
              </label>
            </>
          )}
          <div className="field-grid">
            <label>
              分流（Stream）
              <input
                autoComplete="off"
                list="stream-codes"
                value={stream}
                maxLength={24}
                onChange={(e) => setStream(e.target.value.toUpperCase())}
                placeholder="如 PA，可留空"
              />
            </label>
            <label>
              主修（Major）
              <input
                autoComplete="off"
                list="major-codes"
                value={major}
                maxLength={24}
                onChange={(e) => setMajor(e.target.value.toUpperCase())}
                placeholder="如 ML，可留空"
              />
            </label>
          </div>
          <datalist id="stream-codes">
            {streams.map((code) => (
              <option key={code} value={code} />
            ))}
          </datalist>
          <datalist id="major-codes">
            {majors.map((code) => (
              <option key={code} value={code} />
            ))}
          </datalist>
          {page === 'edit' && (streams.length > 0 || majors.length > 0) && (
            <p className="notice info">
              本学期班次中出现的代码{streams.length ? '　分流 ' + streams.join('、') : ''}
              {majors.length ? '　主修 ' + majors.join('、') : ''}。请按实际在读记录选择。
            </p>
          )}
          <p className="secondary">
            请按 AIMS 记录填写。未填写的分流或主修限制会提示核对。不同专业及方向各自保存草稿。
          </p>
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
