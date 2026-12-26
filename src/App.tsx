import { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react'
import {
  ArrowUpFromLine,
  CalendarDays,
  Check,
  BookOpenText,
  ChevronDown,
  CloudOff,
  FolderOpen,
  GraduationCap,
  Info,
  RefreshCw,
  Settings2,
  ShieldCheck,
  X,
  ArrowRight,
  BookOpen,
} from 'lucide-react'
import type { Item, ImportPackage, LocalData, Profile, Programme, Plan } from './domain/model'
import { createLocal, identity, termName, termCodes, yearString, termYear, termFull } from './domain/model'
import {
  loadSemester,
  persist,
  observeRecords,
  readAfterWrites,
  sameRecords,
  prepareLocal,
  listProgrammes,
  dataKey,
  type Directory,
  type LoadResult,
} from './domain/storage'
import {
  conflictsWith,
  emptySchedule,
  mergeSchedule,
  pickItems,
  sectionMap,
  togglePick,
  totals,
  assess,
  yearRestriction,
} from './domain/planner'
import {
  otherDrafts,
  readOtherDrafts,
  checkYear,
  yearErrors,
  type TermDraft,
} from './domain/academicSelection'
import { getWeeks, hkNow } from './domain/time'
import { Loading, Segments, Select, SummaryName } from './components/common'
import { ProgrammeDialog, ProgrammeList } from './components/Programmes'
import { Courses, CourseInfo } from './components/Courses'
import { Timetable } from './components/Timetable'
import { Help } from './components/Help'
import { Harbour, useAppearance } from './components/Harbour'
import { YearProgress } from './components/YearProgress'
import { AutoPlan } from './components/AutoPlan'
import { Annual } from './components/Annual'
import { Confirm, Curriculum, Plans, PrintPlan, Review, ExportDialog } from './components/Plans'
import { ImportDialog } from './components/ImportDialog'

type Sheet =
  | 'year'
  | 'suggest'
  | 'choose'
  | 'edit'
  | 'new'
  | 'curriculum'
  | 'detail'
  | 'help'
  | 'import'
  | 'save'
  | 'export'
  | 'confirm'
  | null
type Confirmation = {
  title: string
  text: string
  action: string
  destructive?: boolean
  callback: () => void
}
type Initial = { state: LocalData; unavailable: boolean }
export default function App({ directory: d, initial }: { directory: Directory; initial: Initial }) {
  const [state, set] = useState(initial.state)
  const appearance = useAppearance()
  const [groupRequest, chooseGroup] = useState({ owner: '', tab: '全部', serial: 0 })
  const [page, setPage] = useState<'planner' | 'plans'>('planner')
  const [sheet, setSheet] = useState<Sheet>(null)
  const [confirm, setConfirm] = useState<Confirmation>()
  const [mobile, setMobile] = useState<'courses' | 'schedule'>('courses')
  const [selectYear, setSelectYear] = useState(state.profile.cohort)
  const [week, setWeek] = useState('')
  const [preview, setPreview] = useState<Item>()
  const [detail, setDetail] = useState<Item>()
  const [exported, setExported] = useState<Plan>()
  const [error, setError] = useState(initial.unavailable)
  const [message, setMessage] = useState('')
  const [revision, refresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [result, setResult] = useState<LoadResult>()
  const timer = useRef<number>(0)
  const undo = useRef<undefined | (() => void)>(undefined)
  const pendingImport = useRef(false)
  const { profile, term, sample } = state
  const list = useMemo(() => listProgrammes(d, state.programmes), [d, state.programmes])
  const profileLite =
    list.find((p) => p.id === profile.programme && p.cohort === profile.cohort) ??
    d.programmes.find((p) => p.id === 'MSAIB') ??
    d.programmes[0]
  const years = [...new Set([...list.map((p) => p.cohort), d.year, d.year + 1])].sort()
  const id = identity(profile, term)
  const storageKey = dataKey(profileLite, term)
  const siblingKey = JSON.stringify(otherDrafts(state, profile, term))
  const uid = id + '|' + String(sample) + '|' + siblingKey
  const [otherTerms, setOthers] = useState<TermDraft[]>([])
  const restoreId = useRef(0)
  const latestState = useRef(state)
  const previousState = useRef(state)
  latestState.current = state
  const [loadedUID, setLoadedUID] = useState('')
  const ready = !loading && loadedUID === uid && !!result
  const programme = ready ? result!.programme : profileLite
  const schedule = useMemo(() => (ready ? result!.schedule : emptySchedule(term)), [ready, result, term])
  const index = useMemo(() => sectionMap(schedule), [schedule])
  const ids = state.drafts[id] || []
  const items = useMemo(
    () => (sample ? [...index.values()] : pickItems(index, state.drafts[id] || [])),
    [index, sample, id, state.drafts],
  )
  const yearCheck = useMemo(
    () => checkYear(schedule, ready ? otherTerms : []),
    [schedule, otherTerms, ready],
  )
  const issues = sample ? [] : yearErrors(items, yearCheck)
  const weeks = useMemo(
    () =>
      getWeeks(
        [...index.values()].map((x) => x.section),
        term,
      ),
    [index, term],
  )
  const academic = termYear(term)
  const stale = !sample && ready && ids.length > items.length
  const info = totals(items)
  const codeHints = useMemo(() => {
    const stream = new Set<string>(),
      major = new Set<string>()
    for (const { section } of index.values())
      for (const note of section.notes) {
        const kv = note.match(/^only for (stream|major):\s*(.+)$/i)
        if (kv)
          for (const value of kv[2].split(/,\s*/)) {
            if (/^[A-Z0-9_/-]+$/.test(value)) (kv[1].toLowerCase() === 'major' ? major : stream).add(value)
          }
      }
    return { streams: [...stream].sort(), majors: [...major].sort() }
  }, [index])
  const stamp = [...index.values()]
    .map((x) => x.section.asOf)
    .filter(Boolean)
    .sort()
    .at(-1)
  function notify(msg: string, revert?: () => void) {
    undo.current = revert
    setMessage(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), revert ? 8500 : 3000)
  }
  const close = () => {
    pendingImport.current = false
    setSheet(null)
    setPreview(undefined)
  }
  function ask(data: Confirmation) {
    setConfirm(data)
    setSheet('confirm')
  }
  async function syncRecords(lostRace = false) {
    const view = latestState.current
    const fresh = await readAfterWrites()
    if (fresh.unavailable || latestState.current !== view || sameRecords(fresh.state, view)) return
    const incoming = prepareLocal(d, {
      ...fresh.state,
      profile: view.profile,
      term: view.term,
      sample: view.sample,
    })
    previousState.current = incoming
    latestState.current = incoming
    set(incoming)
    restoreId.current++
    setPreview(undefined)
    // Never keep an action open against stale selections. Keep user-entered import text.
    setSheet((current) =>
      current && ['detail', 'confirm', 'save', 'suggest'].includes(current) ? null : current,
    )
    notify(
      lostRace
        ? '另一标签页刚更新了课表，本次操作未覆盖新记录，请核对后重试。'
        : '已同步另一标签页的选课记录',
    )
  }
  useEffect(
    () =>
      observeRecords(() => {
        void syncRecords()
      }),
    [d],
  )
  useLayoutEffect(() => {
    const previous = previousState.current
    if (previous === state) return
    previousState.current = state
    persist(state, previous)
      .then((ok) => {
        if (!ok) void syncRecords(true)
      })
      .catch(() => setError(true))
  }, [state])
  useEffect(() => {
    const signal = new AbortController()
    setLoading(true)
    setWeek('')
    setPreview(undefined)
    Promise.all([
      loadSemester(profileLite, term, sample, d, state.imports, signal.signal),
      readOtherDrafts(state, profile, term, profileLite, d, signal.signal),
    ])
      .then(([v, others]) => {
        if (signal.signal.aborted) return
        setOthers(others)
        setResult(v)
        setLoadedUID(uid)
        setLoading(false)
        if (pendingImport.current) {
          pendingImport.current = false
          setSheet('import')
        }
      })
      .catch((e) => {
        if (!signal.signal.aborted) {
          setLoading(false)
          notify(String(e))
        }
      })
    return () => signal.abort()
  }, [profileLite, term, sample, revision, d, state.imports, uid])
  function autoApply(next: Item[]) {
    const errors = yearErrors(next, yearCheck)
    if (errors.length) {
      close()
      notify(errors[0])
      return
    }
    const before = [...ids]
    editDraft(next.map((x) => x.section.crn))
    setWeek('')
    setMobile('schedule')
    close()
    notify('已应用排班，保存前请核对配套班及先修条件', () => {
      editDraft(before)
      notify('已恢复排班前的草稿')
    })
  }
  function changeTerm(value: string) {
    chooseGroup({ owner: '', tab: '全部', serial: 0 })
    close()
    undo.current = undefined
    setMessage('')
    set({ ...state, term: value })
    setWeek('')
  }
  function changeProfile(p: Programme, next?: Profile, includeSample = false) {
    chooseGroup({ owner: '', tab: '全部', serial: 0 })
    const nextProfile = next ?? {
      programme: p.id,
      cohort: p.cohort,
      registration: p.id,
      stream: '',
      major: '',
    }
    const nextTerm = p.cohort === academic ? term : termCodes(p.cohort)[p.cohort > d.year ? 0 : 1]
    if (includeSample) {
      const blocked = yearErrors(items, yearCheck)
      if (blocked.length) {
        close()
        notify(blocked[0])
        return
      }
    }
    const key = identity(nextProfile, nextTerm)
    const extra = list.some((x) => x.id === p.id && x.cohort === p.cohort)
      ? state.programmes
      : [...state.programmes, p]
    const commit = () => {
      set({
        ...state,
        sample: false,
        profile: nextProfile,
        term: nextTerm,
        programmes: extra,
        drafts: includeSample ? { ...state.drafts, [key]: items.map((i) => i.section.crn) } : state.drafts,
      })
      setSheet(null)
      setPage('planner')
      setSelectYear(p.cohort)
      setMobile('courses')
      setPreview(undefined)
      refresh((n) => n + 1)
      if (!includeSample) {
        undo.current = undefined
        setMessage('')
      }
      if (includeSample) notify('已将示例班次加入个人草稿，可自由调整')
    }
    if (includeSample && state.drafts[key]?.length)
      ask({
        title: '载入示例课表？',
        text: '这会替换当前专业本学期的草稿，已保存的方案不会改变。',
        action: '载入示例',
        callback: commit,
      })
    else commit()
  }
  function useExample() {
    const p = d.programmes.find((p) => p.id === (d.demoId || 'MSAIB')) ?? d.programmes[0]
    changeProfile(p, undefined, true)
  }
  function editDraft(newIds: string[]) {
    set((s) => ({ ...s, drafts: { ...s.drafts, [id]: newIds } }))
  }
  function chooseItem(next: Item) {
    if (sample) {
      useExample()
      return
    }
    const removed = ids.includes(next.section.crn),
      clashes = conflictsWith(items, next)
    const commit = () => {
      close()
      editDraft(togglePick(items, next))
      notify(next.course.code + ' ' + next.section.label + (removed ? ' 已移除' : ' 已加入课表'))
    }
    if (!removed) {
      const blocked = yearErrors([next], yearCheck)
      if (blocked.length) {
        close()
        notify(blocked[0])
        return
      }
    }
    if (!removed && assess(next.section, profile, programme).blocked.length) {
      notify('此班次与当前专业或方向限制不符')
      return
    }
    const yearBlock = yearRestriction(
      programme.courses.find((c) => c.code === next.course.code),
      term,
      profile.cohort,
    )
    if (!removed && yearBlock) {
      notify(yearBlock)
      return
    }
    if (!removed && clashes.length)
      ask({
        title: '上课时间有冲突',
        text:
          next.course.code +
          ' ' +
          next.section.label +
          ' 与 ' +
          clashes.map((x) => x.course.code + ' ' + x.section.label).join('、') +
          ' 时间重叠。可暂时加入比较，正式保存方案前需要解决冲突。',
        action: '暂时加入',
        callback: commit,
      })
    else commit()
  }
  function openItem(item: Item) {
    setPreview(undefined)
    setDetail(item)
    setSheet('detail')
  }
  function clearDraft() {
    ask({
      title: '清空当前学期？',
      text:
        '只清除 ' +
        profile.registration +
        ' 在 ' +
        termFull(term) +
        ' 的草稿。其他学期、已保存的方案和个人导入不会改变。',
      action: '清空草稿',
      destructive: true,
      callback: () => {
        editDraft([])
        notify('本学期草稿已清空')
      },
    })
  }
  function buildPlan(name: string): Plan {
    return {
      id: globalThis.crypto?.randomUUID?.() ?? String(Date.now()),
      name,
      term,
      profile: { ...profile },
      items,
      crns: items.map((x) => x.section.crn),
      updated: hkNow(),
    }
  }
  function storePlan(name: string) {
    if (issues.length) {
      close()
      notify(issues[0])
      return
    }
    const saved = buildPlan(name)
    set((s) => ({ ...s, plans: [saved, ...s.plans] }))
    close()
    setPage('plans')
    notify(error ? '方案暂存于当前页面，请及时导出' : '已保存，可在“我的方案”中查看')
  }
  async function openPlan(plan: Plan) {
    const target = list.find((p) => p.id === plan.profile.programme && p.cohort === plan.profile.cohort)
    if (!target) {
      notify('该旧方案已不在当前专业目录，原存档仍可导出。')
      return
    }
    const token = ++restoreId.current
    const controller = new AbortController()
    try {
      const [data, other] = await Promise.all([
        loadSemester(target, plan.term, false, d, state.imports, controller.signal),
        readOtherDrafts(state, plan.profile, plan.term, target, d, controller.signal),
      ])
      if (token !== restoreId.current || latestState.current !== state) return
      const current = pickItems(sectionMap(data.schedule), plan.crns)
      const previous = new Map(plan.items.map((i) => [i.section.crn, i.course.code]))
      if (
        current.length !== plan.crns.length ||
        current.some((i) => previous.get(i.section.crn) !== i.course.code)
      ) {
        notify('存档中的班次已缺失或更换了课号，未改动草稿。请先核对该期数据。')
        return
      }
      const conflicts = yearErrors(current, checkYear(data.schedule, other))
      const locked = current.find(
        (i) =>
          yearRestriction(
            data.programme.courses.find((r) => r.code === i.course.code),
            plan.term,
            plan.profile.cohort,
          ) || assess(i.section, plan.profile, data.programme).blocked.length,
      )
      if (locked) conflicts.push(locked.course.code + ' 不符合当前的专业或年级限制。')
      if (conflicts.length) {
        ask({
          title: '无法载入这份方案',
          text: conflicts.join(' ') + ' 原草稿和存档均已保留。',
          action: '知道了',
          callback: close,
        })
        return
      }
    } catch {
      notify('暂时无法核对跨学期草稿，未载入方案。请稍后重试。')
      return
    }
    const key = identity(plan.profile, plan.term)
    const commit = () => {
      set((s) => ({
        ...s,
        profile: plan.profile,
        term: plan.term,
        sample: false,
        drafts: { ...s.drafts, [key]: [...plan.crns] },
      }))
      setSelectYear(plan.profile.cohort)
      setPage('planner')
      setMobile('schedule')
      setPreview(undefined)
      setWeek('')
      notify('草稿已载入，班次按当前数据重新匹配')
    }
    if (state.drafts[key]?.length && state.drafts[key].join() !== plan.crns.join())
      ask({
        title: '载入存档到课表？',
        text: '同专业、同学期的当前草稿会被替换，保存的其他方案不受影响。',
        action: '载入方案',
        callback: commit,
      })
    else commit()
  }
  function exportPlan(plan: Plan) {
    setExported(plan)
    setSheet('export')
  }
  function showImport() {
    if (sample) {
      pendingImport.current = true
      setSheet('choose')
      notify('请先选择要导入的硕士专业')
    } else setSheet('import')
  }
  function applyImport(packet: ImportPackage) {
    const old = state.imports[storageKey] || emptySchedule(term)
    const merged = mergeSchedule(old, packet)
    const partial: ImportPackage = {
      ...merged,
      programme: packet.programme ?? state.imports[storageKey]?.programme,
    }
    set({ ...state, imports: { ...state.imports, [storageKey]: partial } })
    close()
    setPage('planner')
    setMobile('courses')
    notify('已导入 ' + packet.courses.flatMap((c) => c.sections).length + ' 个班次，仅本机可见')
  }
  function resetImport() {
    ask({
      title: '撤销个人导入？',
      text: '移除本专业本学期导入的班次，回到分专业课表。已保存方案仍保留当时的明细。',
      action: '撤销导入',
      destructive: true,
      callback: () => {
        const imports = { ...state.imports }
        delete imports[storageKey]
        set({ ...state, imports })
        notify('本学期已恢复默认数据')
      },
    })
  }
  function erase() {
    ask({
      title: '清除本机数据？',
      text: '当前浏览器中的所有草稿、已保存方案、手动添加的专业和导入资料都将被清除，无法恢复。',
      action: '全部清除',
      destructive: true,
      callback: () => {
        set(prepareLocal(d, createLocal()))
        setPage('planner')
        setMobile('courses')
        setSelectYear(d.year)
        notify('本机选课记录已清除')
      },
    })
  }
  const sideOptions = {
    yearCheck,
    onJump: changeTerm,
    term,
    schedule,
    profile,
    programme,
    items,
    onPick: chooseItem,
    onOpen: openItem,
    onPreview: setPreview,
    onImport: showImport,
    onSuggest: () => setSheet('suggest'),
    onRetry: () => refresh((n) => n + 1),
    onCurriculum: () => setSheet('curriculum'),
    reason: result?.reason || '',
  }
  const admissionsOnly = sample && selectYear !== d.year
  const heading = page === 'plans' ? '我的方案' : sample ? '选择你的专业' : <SummaryName p={programme} />
  const changeYear = (v: string) => {
    const year = Number(v)
    setMobile('courses')
    setSelectYear(year)
    if (!sample) changeTerm(termCodes(year)[Math.max(0, termCodes(academic).indexOf(term))])
  }
  return (
    <>
      <Harbour animate={appearance.animate} />
      <div className="shell">
        <header className="topbar">
          <button
            className="brand"
            onClick={() => {
              setPage('planner')
              setMobile('courses')
            }}
            aria-label="CityU Planner，返回选课"
          >
            <img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" />
            <span>
              CityU <b>Planner</b>
            </span>
          </button>
          <Segments
            value={page}
            label="主导航"
            onChange={setPage}
            className="nav glass"
            options={[
              [
                'planner',
                <>
                  <CalendarDays size={17} />
                  模拟选课
                </>,
              ],
              [
                'plans',
                <>
                  <FolderOpen size={17} />
                  我的方案
                </>,
              ],
            ]}
          />
          <div className="header-actions">
            <button className="glass light-button upload" onClick={showImport} aria-label="导入数据">
              <ArrowUpFromLine size={17} />
              <span>导入数据</span>
            </button>
            <button
              className="glass light-button guide-entry"
              aria-label="使用说明"
              title="选课指南与显示设置"
              onClick={() => setSheet('help')}
            >
              <BookOpenText size={17} />
              <span>使用说明</span>
            </button>
          </div>
        </header>
        <main className={'main ' + (page === 'plans' ? 'plans-main' : '')}>
          <div className="intro">
            <div className="context">
              {page === 'planner' && !sample ? (
                <button
                  className="heading-switch"
                  onClick={() => {
                    setSelectYear(profile.cohort)
                    setSheet('choose')
                  }}
                  title="切换硕士专业"
                  aria-label={programme.name + '，切换专业'}
                >
                  <h1>{heading}</h1>
                  <span className="chev">
                    <ChevronDown size={20} strokeWidth={2.3} />
                  </span>
                </button>
              ) : (
                <h1>{heading}</h1>
              )}
              {page === 'plans' ? (
                <div className="under-title">共 {state.plans.length} 份方案，保存在当前浏览器</div>
              ) : sample ? (
                <div className="under-title">
                  {admissionsOnly
                    ? '浏览已公布的招生项目，或自行导入当届班次'
                    : '选专业，加入班次，再核对学年学分'}
                </div>
              ) : (
                <div className="under-title prog-context">
                  <span>
                    {profile.registration}
                    {profile.stream ? ' / ' + profile.stream : ''}
                    {profile.major ? ' / ' + profile.major : ''}
                  </span>
                  <i />
                  <span>{programme.school}</span>
                  <i />
                  <button className="plain-link" onClick={() => setSheet('curriculum')}>
                    <GraduationCap size={16} />
                    培养方案
                  </button>
                  <i />
                  <button className="plain-link" onClick={() => setSheet('year')}>
                    <CalendarDays size={15} />
                    学年安排
                  </button>
                  <button
                    className="minibtn"
                    title="设置专业及分流"
                    aria-label="设置专业及分流"
                    onClick={() => setSheet('edit')}
                  >
                    <Settings2 size={16} />
                  </button>
                </div>
              )}
            </div>
            {page === 'planner' ? (
              <div className="term-controls">
                <Select
                  label={sample ? '入学学年' : '课表学年'}
                  value={String(sample ? selectYear : academic)}
                  onChange={changeYear}
                  options={years
                    .filter((y) => sample || y >= profile.cohort)
                    .map((y) => [String(y), yearString(y) + (sample ? ' 入学' : ' 学年')])}
                  className="year-select glass"
                />
                {(!sample || selectYear === d.year) && (
                  <Segments
                    label="开课学期"
                    options={(sample ? d.terms : termCodes(academic)).map((t) => [t, termName(t)] as const)}
                    value={term}
                    onChange={changeTerm}
                    className="term glass"
                  />
                )}
              </div>
            ) : (
              <button className="light-button glass" onClick={() => setPage('planner')}>
                继续选课
                <ArrowRight size={16} />
              </button>
            )}
          </div>
          {error && (
            <div className="banner warning">
              <CloudOff size={16} />
              本浏览器无法持久保存。请保持页面打开，并及时导出课表。
            </div>
          )}
          {page === 'plans' ? (
            <Plans
              plans={state.plans}
              list={list}
              onOpen={openPlan}
              onExport={exportPlan}
              onBack={() => setPage('planner')}
              onDelete={(plan) =>
                ask({
                  title: '删除保存的方案？',
                  text: '将删除“' + plan.name + '”。当前选课草稿会保留。',
                  action: '删除方案',
                  destructive: true,
                  callback: () => {
                    set((s) => ({ ...s, plans: s.plans.filter((x) => x.id !== plan.id) }))
                    notify('已删除方案')
                  },
                })
              }
            />
          ) : (
            <>
              {!sample && ready && issues.length > 0 && (
                <div className="banner warning" role="alert">
                  <Info size={15} />
                  {issues[0]}
                  <button className="text-btn" onClick={() => setSheet('year')}>
                    检查学年安排
                  </button>
                </div>
              )}
              {stale && (
                <div className="banner warning">
                  <Info size={15} />
                  {ids.length - items.length} 个旧班次未在本次数据中找到，请重新核对。存档仍保留明细。
                  <button className="text-btn" onClick={() => editDraft(items.map((i) => i.section.crn))}>
                    移除失效项
                  </button>
                </div>
              )}
              {!admissionsOnly && (
                <YearProgress
                  items={items}
                  yearCheck={yearCheck}
                  term={term}
                  ready={ready}
                  sample={sample}
                  programme={programme}
                  stale={stale}
                  onDetails={() => setSheet('year')}
                  onRequirements={() => setSheet('curriculum')}
                  onGroup={(tab) => {
                    setPreview(undefined)
                    setMobile('courses')
                    chooseGroup((v) => ({ owner: id, tab, serial: v.serial + 1 }))
                  }}
                  onJump={changeTerm}
                />
              )}
              <div className={'workspace mobile-' + mobile}>
                <aside className="panel glass sidebar" aria-label={sample ? '选择专业' : '查找课程'}>
                  {sample ? (
                    <ProgrammeList
                      key={selectYear}
                      programmes={list}
                      year={selectYear}
                      onSelect={(p) => changeProfile(p)}
                      onCustom={() => setSheet('new')}
                    />
                  ) : ready ? (
                    <Courses
                      {...sideOptions}
                      key={id + '|' + groupRequest.serial}
                      initialGroup={groupRequest.owner === id ? groupRequest.tab : '全部'}
                    />
                  ) : (
                    <Loading />
                  )}
                </aside>
                {admissionsOnly ? (
                  <section className="glass panel timetable">
                    <div className="blank future-empty">
                      <GraduationCap size={42} />
                      <h2>{yearString(selectYear)} 招生项目</h2>
                      <p>
                        校方公布培养方案和班次后，即可按专业模拟选课。
                        <br />
                        如果已收到院系课表，请先选专业，再导入课程。
                      </p>
                      <button className="soft" onClick={() => changeYear(String(d.year))}>
                        查看 {yearString(d.year)} 在读课表
                      </button>
                    </div>
                  </section>
                ) : ready ? (
                  <Timetable
                    key={uid}
                    items={items}
                    sample={sample}
                    preview={preview}
                    programme={programme}
                    weeks={weeks}
                    week={week}
                    setWeek={setWeek}
                    onShow={openItem}
                    onRemove={chooseItem}
                    onExport={() =>
                      exportPlan(
                        buildPlan((sample ? '示例 · ' : '') + programme.name + ' · ' + termFull(term)),
                      )
                    }
                    onClear={clearDraft}
                    onFinish={() => setSheet('save')}
                    onExplore={useExample}
                  />
                ) : (
                  <section className="glass panel timetable">
                    <Loading />
                  </section>
                )}
              </div>
              <div className="mobile-actions glass">
                <Segments
                  label="移动页面板"
                  className="mobile-switch"
                  options={[
                    [
                      'courses',
                      <>
                        <BookOpen size={16} />
                        {sample ? '选择专业' : '选课程'}
                      </>,
                    ],
                    [
                      'schedule',
                      <>
                        <CalendarDays size={16} />
                        {admissionsOnly ? '招生说明' : sample ? '示例课表' : '课表 · ' + info.courses}
                      </>,
                    ],
                  ]}
                  value={mobile}
                  onChange={setMobile}
                />
                {admissionsOnly ? (
                  <button className="text-btn accent" onClick={() => changeYear(String(d.year))}>
                    返回本届
                  </button>
                ) : sample ? (
                  <button className="text-btn accent" onClick={useExample}>
                    试排示例
                    <ArrowRight size={15} />
                  </button>
                ) : (
                  <button className="primary" disabled={!items.length} onClick={() => setSheet('save')}>
                    保存方案
                  </button>
                )}
              </div>
            </>
          )}
        </main>
        <footer className="site-footer">
          <span>
            <ShieldCheck size={14} />
            仅供模拟，正式选课以学校 AIMS 为准
          </span>
          {page === 'planner' && !admissionsOnly && (
            <button onClick={() => setSheet('help')}>
              <RefreshCw size={12} />
              {sample
                ? '示例课表 · ' + yearString(d.year)
                : state.imports[storageKey]
                  ? '含本机导入数据'
                  : 'AIMS 课表快照'}
              {stamp ? '　' + stamp.slice(0, 10) : ''}
              <Info size={13} />
            </button>
          )}
        </footer>
      </div>
      {message && (
        <div role="status" className="toast glass">
          <Check size={17} />
          <span>{message}</span>
          {undo.current && (
            <button className="text-btn accent" onClick={undo.current}>
              撤销
            </button>
          )}
          <button className="minibtn" aria-label="隐藏提示" onClick={() => setMessage('')}>
            <X size={14} />
          </button>
        </div>
      )}
      {(sheet === 'choose' || sheet === 'edit' || sheet === 'new') && (
        <ProgrammeDialog
          {...(sheet === 'edit' ? codeHints : {})}
          list={list}
          years={years}
          initialYear={sample ? selectYear : profile.cohort}
          mode={sheet}
          profile={profile}
          onChoose={changeProfile}
          onClose={close}
        />
      )}
      {sheet === 'year' && (
        <Annual state={state} programme={programme} directory={d} onClose={close} onJump={changeTerm} />
      )}
      {sheet === 'suggest' && (
        <AutoPlan
          yearCheck={yearCheck}
          items={items}
          schedule={schedule}
          programme={programme}
          profile={profile}
          onClose={close}
          onApply={autoApply}
        />
      )}
      {sheet === 'detail' && detail && (
        <CourseInfo
          otherIssue={yearCheck.issues.get(detail.section.crn)}
          item={detail}
          sample={sample}
          items={items}
          profile={profile}
          programme={programme}
          term={term}
          onClose={close}
          onPick={chooseItem}
        />
      )}
      {sheet === 'curriculum' && (
        <Curriculum
          yearCheck={yearCheck}
          profile={profile}
          programme={programme}
          items={items}
          schedule={schedule}
          onClose={close}
          onEdit={() => setSheet('edit')}
        />
      )}
      {sheet === 'help' && (
        <Help
          appearance={appearance}
          programme={sample ? undefined : programme}
          onImport={showImport}
          onErase={erase}
          onClose={close}
        />
      )}
      {sheet === 'save' && (
        <Review
          yearIssues={issues}
          items={items}
          profile={profile}
          term={term}
          programme={programme}
          onClose={close}
          onSave={storePlan}
          existing={
            state.plans.filter((p) => p.term === term && p.profile.programme === profile.programme).length
          }
        />
      )}
      {sheet === 'export' && exported && (
        <>
          <ExportDialog plan={exported} onClose={close} />
          <PrintPlan plan={exported} />
        </>
      )}
      {sheet === 'import' && (
        <ImportDialog
          profile={profile}
          programme={programme}
          base={schedule}
          onApply={applyImport}
          onHelp={() => setSheet('help')}
          onClose={close}
          onReset={state.imports[storageKey] ? resetImport : undefined}
        />
      )}
      {sheet === 'confirm' && confirm && (
        <Confirm
          {...confirm}
          onClose={close}
          onConfirm={() => {
            close()
            confirm.callback()
          }}
        />
      )}
    </>
  )
}
