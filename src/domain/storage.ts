import { createStore, get, update } from 'idb-keyval'
import { createLocal, type ImportPackage, type LocalData, type Programme, type Schedule } from './model'
import { programmePath } from './distribution'
import { emptySchedule, mergeSchedule } from './planner'
export type Directory = {
  year: number
  programmes: Programme[]
  upcoming: Programme[]
  terms: string[]
  updated: string
  demoId?: string
}
export function prepareLocal(d: Directory, s: LocalData): LocalData {
  const listed = [...d.programmes, ...d.upcoming, ...s.programmes].some(
    (p) => p.type === 'taught' && p.cohort === s.profile.cohort && p.id === s.profile.programme,
  )
  if (listed && (!s.sample || (s.profile.cohort === d.year && d.terms.includes(s.term)))) return s
  const p = d.programmes.find((p) => p.id === (d.demoId || 'MSAIB')) ?? d.programmes[0]
  return {
    ...s,
    sample: true,
    profile: { programme: p.id, registration: p.id, cohort: p.cohort, major: '', stream: '' },
    term: d.terms.find((t) => t.endsWith('02')) ?? d.terms[0],
  }
}
const store = () => createStore('cityu-planner-v1', 'state')
let db: ReturnType<typeof store> | undefined
const key = 'planner'
const journalKey = 'cityu-planner-v1:uncommitted'
type SharedField = 'drafts' | 'plans' | 'programmes' | 'imports'
type JournalEntry = {
  navigation: Pick<LocalData, 'profile' | 'term' | 'sample'>
  changed: [SharedField, unknown, unknown][]
}
const inFlight: JournalEntry[] = []
let started = false
function checkpoint() {
  // Very short-lived, per-tab recovery data. Do not duplicate the full course library.
  try {
    if (inFlight.length) sessionStorage.setItem(journalKey, JSON.stringify(inFlight))
    else sessionStorage.removeItem(journalKey)
  } catch {
    // Quota-restricted browsers can still use IndexedDB.
    try {
      sessionStorage.removeItem(journalKey)
    } catch {
      /* private storage is unavailable */
    }
  }
}
async function recoverPending() {
  if (started || typeof window === 'undefined') return
  started = true
  let entries: JournalEntry[]
  try {
    const text = sessionStorage.getItem(journalKey)
    if (!text) return
    entries = JSON.parse(text)
    if (!Array.isArray(entries) || !entries.length) return
  } catch {
    return
  }
  await update<LocalData>(
    key,
    (latest) => {
      let next = latest ?? createLocal()
      for (const { navigation, changed } of entries) {
        // Replay a delta only over its own baseline. A newer edit in another tab wins.
        if (!navigation?.profile || !Array.isArray(changed)) continue
        if (
          !changed.every(
            ([field, before, after]) =>
              contentFields.includes(field) &&
              (JSON.stringify(next[field]) === JSON.stringify(before) ||
                JSON.stringify(next[field]) === JSON.stringify(after)),
          )
        )
          continue
        next = { ...next, profile: navigation.profile, term: navigation.term, sample: navigation.sample }
        for (const [field, , after] of changed) Object.assign(next, { [field]: after })
      }
      return next
    },
    db,
  )
  checkpoint()
  getChannel()?.postMessage('changed')
}
export async function readLocal(): Promise<{ state: LocalData; unavailable: boolean }> {
  try {
    db ??= store()
    await recoverPending()
    const d = await get<LocalData>(key, db)
    if (!d || !d.profile || !d.drafts || !d.plans) return { state: createLocal(), unavailable: false }
    return { state: d, unavailable: false }
  } catch {
    return { state: createLocal(), unavailable: true }
  }
}
// Keep each tab's navigation local. Only the actual planner records need to be shared.
const contentFields = ['drafts', 'plans', 'programmes', 'imports'] as const
export function sameRecords(a: LocalData, b: LocalData) {
  return contentFields.every(
    (field) => a[field] === b[field] || JSON.stringify(a[field]) === JSON.stringify(b[field]),
  )
}
let channel: BroadcastChannel | undefined
function getChannel() {
  try {
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined')
      channel ??= new BroadcastChannel('cityu-planner-v1:updates')
  } catch {
    /* The focus fallback still works in restricted browsers. */
  }
  return channel
}
let pending = Promise.resolve()
export async function readAfterWrites() {
  await pending
  return readLocal()
}
export function observeRecords(listener: () => void) {
  const bus = getChannel()
  const read = () => {
    if (document.visibilityState === 'visible') listener()
  }
  bus?.addEventListener('message', listener)
  window.addEventListener('focus', read)
  document.addEventListener('visibilitychange', read)
  window.addEventListener('pageshow', read)
  return () => {
    bus?.removeEventListener('message', listener)
    window.removeEventListener('focus', read)
    document.removeEventListener('visibilitychange', read)
    window.removeEventListener('pageshow', read)
  }
}
export function persist(data: LocalData, previous: LocalData) {
  const journal: JournalEntry = {
    navigation: { profile: data.profile, term: data.term, sample: data.sample },
    changed: contentFields
      .filter((field) => previous[field] !== data[field])
      .map((field) => [field, previous[field], data[field]]),
  }
  inFlight.push(journal)
  checkpoint()
  // Validate against the last state seen by this tab inside the same IndexedDB transaction.
  // A stale tab cannot replace a newer draft or restore something another tab removed.
  const write = pending
    .then(async () => {
      db ??= store()
      let stale = false
      const changed = !sameRecords(previous, data)
      await update<LocalData>(
        key,
        (actual) => {
          if (actual?.drafts && !sameRecords(actual, previous) && !sameRecords(actual, data)) {
            stale = true
            return actual
          }
          return data
        },
        db,
      )
      if (changed && !stale) getChannel()?.postMessage('changed')
      return !stale
    })
    .finally(() => {
      const pos = inFlight.indexOf(journal)
      if (pos >= 0) inFlight.splice(pos, 1)
      checkpoint()
    })
  pending = write.then(
    () => {},
    () => {},
  )
  return write
}
const assets = (p: string) => import.meta.env.BASE_URL + p
export async function fetchData<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, cache: 'no-cache', credentials: 'omit' })
  if (!response.ok) throw Error('数据未发布或请求失败（' + response.status + '）')
  const content = await response.text()
  if (content.trimStart().startsWith('<')) throw Error('当前地址没有该专业的课表文件')
  return JSON.parse(content) as T
}
export const loadDirectory = () => fetchData<Directory>(assets('data/directory.json'))
export function listProgrammes(d: Directory, extra: Programme[]) {
  const map = new Map([...d.programmes, ...d.upcoming].map((p) => [p.cohort + '|' + p.id, p]))
  for (const p of extra) map.set(p.cohort + '|' + p.id, p)
  return [...map.values()].filter((p) => p.type === 'taught')
}
export const dataKey = (p: Programme, term: string) => [p.cohort, p.id, term].join('|')
export type LoadResult = { programme: Programme; schedule: Schedule; reason: string }
export async function loadSemester(
  p: Programme,
  term: string,
  sample: boolean,
  d: Directory,
  imports: LocalData['imports'],
  signal: AbortSignal,
): Promise<LoadResult> {
  let programme = p,
    schedule = emptySchedule(term),
    reason = ''
  const local = imports[dataKey(p, term)]
  const isPublished =
    d.programmes.some((x) => x.cohort === p.cohort && x.id === p.id) && d.terms.includes(term)
  try {
    if (sample) {
      const demo = await fetchData<ImportPackage>(assets('data/preview-' + term + '.json'), signal)
      if (demo.term !== term) throw Error('示例学期不一致')
      schedule = demo
      if (demo.programme?.id === p.id && demo.programme.cohort === p.cohort) programme = demo.programme
    } else if (isPublished) {
      const root = String(import.meta.env.VITE_PROFILE_BASE || assets('profiles/')).replace(/\/?$/, '/')
      const packet = await fetchData<ImportPackage>(root + programmePath(p, term), signal)
      if (
        packet.term !== term ||
        packet.programme?.id !== p.id ||
        packet.programme.cohort !== p.cohort ||
        packet.schema !== 'cityu.schedule/v1' ||
        !Array.isArray(packet.courses)
      )
        throw Error('专业或学期不匹配')
      programme = packet.programme
      schedule = packet
    } else if (!local) reason = p.note || '这个学期还没有发布班次。可以导入自己的课程资料。'
  } catch (e) {
    if (signal.aborted) throw e
    reason = '暂时无法加载专业课表，请重试或导入文件。'
  }
  if (!sample && local) {
    try {
      schedule = mergeSchedule(schedule, local)
      if (local.programme) programme = local.programme
    } catch (err) {
      reason = '个人数据暂未合并。' + String((err as Error).message)
    }
  }
  return { programme, schedule, reason }
}
