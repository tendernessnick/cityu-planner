import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  existsSync,
  statSync,
  renameSync,
} from 'node:fs'
import { resolve, relative, dirname, sep } from 'node:path'
import { zipSync, unzipSync, strToU8 } from 'fflate'
import { createHash } from 'node:crypto'
import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { packets, readJSON, root, work, writeJSON } from './paths'
import type { Directory } from '../src/domain/storage'
import type { ImportPackage } from '../src/domain/model'
import { programmePath } from '../src/domain/distribution'

const site = resolve(root, 'dist'),
  delivery = resolve(work, '发布')
const dir = readJSON<Directory>(resolve(site, 'data/directory.json'))
ok(
  [...dir.programmes, ...dir.upcoming].every((p) => p.type === 'taught'),
  '发布目录只允许授课型硕士',
)
const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const contents: Record<string, Uint8Array> = {}
function add(full: string, key: string) {
  if (!/^[a-zA-Z0-9_./-]+$/.test(key) || key.includes('..')) throw Error('路径不符合发布约束 ' + key)
  const data = readFileSync(full)
  if (
    /\.(?:json|html|css|js)$/.test(key) &&
    /session_hint=|JSESSIONID=|session_token|Set-Cookie|file:\/\/\/|[a-z]:\\\\(?:Users|[^\\/" ]{2,50})\\\\|banweb\.cityu\.edu\.hk\/pls\/PROD\/(?:twbkwbis|hwscrssh_cityu)/i.test(
      data.toString('utf8'),
    )
  )
    throw Error('发现本机或会话字段 ' + key)
  contents[key] = data
}
function walk(path: string) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const file = resolve(path, entry.name)
    if (entry.isDirectory()) {
      walk(file)
      continue
    }
    const k = relative(site, file).split(sep).join('/')
    if (k.startsWith('data/preview-') && !dir.terms.some((t) => k === 'data/preview-' + t + '.json'))
      continue
    if (
      !/^(?:index\.html|icon\.svg|harbour\.webp|third-party\.txt|section-template\.xlsx|data\/(?:directory|preview-20\d{4})\.json|assets\/[a-zA-Z0-9_.-]+\.(?:js|css|webp|svg))$/.test(
        k,
      )
    )
      throw Error('非预期发布文件 ' + k)
    add(file, k)
  }
}
walk(site)
const webCount = Object.keys(contents).length
const pending: string[] = []
const archives: Record<string, Uint8Array> = {}
for (const p of dir.programmes)
  for (const t of dir.terms) {
    const key = programmePath(p, t),
      file = resolve(packets, key)
    if (!existsSync(file)) {
      pending.push(key)
      continue
    }
    const payload = readJSON<ImportPackage>(file)
    equal(payload.programme?.id, p.id)
    equal(payload.programme?.type, 'taught')
    ok(
      payload.courses.every((c) => c.sections.every((s) => s.level.split(/\s+/).includes('P'))),
      '班次层级不匹配',
    )
    equal(payload.term, t)
    equal(payload.programme?.cohort, p.cohort)
    add(file, 'profiles/' + key)
  }
if (pending.length) throw Error('缺少 ' + pending.length + ' 份专业文件，请先生成相应学期数据')
const manifest = Object.entries(contents)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([key, d]) => ({ key, bytes: d.length, sha256: hash(d) }))
const version = hash(strToU8(JSON.stringify(manifest))).slice(0, 12)
const folder = resolve(delivery, version, '站点')
for (const [k, bytes] of Object.entries(contents)) {
  const dst = resolve(folder, k)
  mkdirSync(dirname(dst), { recursive: true })
  writeFileSync(dst, bytes)
  if (!statSync(dst).isFile() || hash(readFileSync(dst)) !== hash(bytes)) throw Error('写入校验失败 ' + k)
}
function writeArchive(name: string, files: Record<string, Uint8Array>) {
  const path = resolve(delivery, name + '.zip')
  const zip = zipSync(files, { level: 7 })
  const read = unzipSync(zip)
  deepStrictEqual(Object.keys(read).sort(), Object.keys(files).sort())
  for (const [k, v] of Object.entries(files)) equal(hash(read[k]), hash(v))
  writeFileSync(path + '.tmp', zip)
  renameSync(path + '.tmp', path)
  return { name, bytes: zip.length, sha256: hash(zip), count: Object.keys(files).length }
}
const cloud = writeArchive('CityUPlanner-CloudBase', contents)
for (const [key, data] of Object.entries(contents)) archives['CityUPlanner/dist/' + key] = data
archives['CityUPlanner/scripts/serve.mjs'] = readFileSync(resolve(root, 'scripts/serve.mjs'))
archives['CityUPlanner/Start.cmd'] = readFileSync(resolve(root, '启动本地课表.cmd'))
archives['CityUPlanner/使用说明.txt'] = strToU8(
  '\uFEFFCityU Planner 本机版\r\n\r\n先解压全部文件，已安装 Node.js 22.12 或更高版本的 Windows 电脑可双击 Start.cmd。\r\n首次进入请选择自己的专业和学期，个人草稿和方案保存在该浏览器。直接双击 dist/index.html 无法加载分专业数据。\r\n若页面未自动打开，请在服务窗口运行时访问 http://127.0.0.1:5178/ 。关闭服务窗口即可停止。\r\n网页数据为快照，模拟不会占用学校名额。请在 AIMS 核对余位、限制和最终注册结果。',
)
const offline = writeArchive('CityUPlanner-本机版', archives)
ok(manifest.length === webCount + dir.terms.length * dir.programmes.length)
const report = { version, webCount, profileCount: manifest.length - webCount, folder, cloud, offline }
writeJSON(resolve(delivery, version, '文件清单.json'), manifest)
writeJSON(resolve(delivery, '当前版本.json'), report)
console.log(report)
