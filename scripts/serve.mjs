/** The local launcher only needs Node.js. No installation, no external network binding. */
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { resolve, dirname, sep, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const site = resolve(process.env.CITYU_STATIC_ROOT || resolve(root, 'dist'))
const localPackets = resolve(process.env.CITYU_DATA_HOME || resolve(root, '../开发资料'), '按需课表')
const data = existsSync(resolve(site, 'profiles'))
  ? resolve(site, 'profiles')
  : process.env.CITYU_DATA_HOME || existsSync(localPackets)
    ? localPackets
    : resolve(root, 'data/profiles')
const host = '127.0.0.1',
  port = Number(process.env.CITYU_PORT || 5178),
  url = 'http://' + host + ':' + port + '/'
const open = process.argv.includes('--open')
const mime = {
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}
if (!existsSync(resolve(site, 'index.html'))) throw Error('缺少构建结果，请在工程目录运行 npm run build。')
function show() {
  console.log('CityU Planner   ' + url)
  if (!open) return
  const cmd =
    process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const child = spawn(cmd, [url], { shell: false, stdio: 'ignore', detached: true, windowsHide: true })
  child.on('error', () => console.log('请复制上方地址到浏览器。'))
  child.unref()
}
const server = createServer((req, res) => {
  const finish = (n, msg) => {
    res.writeHead(n, { 'Content-Type': 'text/plain;charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(msg)
  }
  if (!['HEAD', 'GET'].includes(req.method)) return finish(405, '仅支持读取')
  if (req.headers.host !== host + ':' + port && req.headers.host !== 'localhost:' + port)
    return finish(403, '仅限本机访问')
  const path = (req.url || '/').split('?')[0]
  const isData = path.startsWith('/profiles/')
  const name = path === '/' ? 'index.html' : isData ? path.slice(10) : path.slice(1)
  const allowed = isData
    ? /^v1\/20\d{2}\/[A-Z0-9_-]+\/20\d{2}(?:09|02|06)\.json$/.test(name)
    : /^(?:index\.html|icon\.svg|harbour\.webp|third-party\.txt|section-template\.xlsx|data\/(?:directory|preview-20\d{4})\.json|assets\/[A-Za-z0-9_.-]+\.(?:js|css|webp|svg))$/.test(
        name,
      )
  const folder = isData ? data : site,
    file = resolve(folder, name)
  const info =
    allowed && file.startsWith(folder + sep) ? statSync(file, { throwIfNoEntry: false }) : undefined
  if (!info?.isFile()) return finish(404, '未找到课程资料')
  res.writeHead(200, {
    'Content-Type': mime[extname(file)] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; connect-src 'self' https:",
  })
  if (req.method === 'HEAD') return res.end()
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res)
})
server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    try {
      const r = await fetch(url + 'data/directory.json', { signal: AbortSignal.timeout(2500) })
      const d = await r.json()
      if (Array.isArray(d.programmes) && d.programmes.some((p) => p.id === 'MSAIB')) {
        show()
        return
      }
    } catch {}
    console.error('端口 ' + port + ' 正被其他程序使用，可指定 CITYU_PORT 后重试。')
  } else console.error(error.message)
  process.exitCode = 1
})
server.listen(port, host, () => {
  show()
  console.log('仅本机访问。关闭这个窗口或按 Ctrl+C 可停止服务。')
})
