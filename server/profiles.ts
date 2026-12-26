import { resolve, sep } from 'node:path'
import { createReadStream, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { packets } from '../scripts/paths.ts'
// 只提供单专业/学期文件，绝不把原始快照或任意文件路径作为站点资源。
export function profiles(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = (req.url || '').split('?')[0]
  const base = '/profiles/'
  if (!url.startsWith(base)) return next()
  const path = url.slice(base.length)
  const dest = resolve(packets, path)
  const ok = /^v1\/20\d{2}\/[A-Z0-9_-]{1,32}\/20\d{2}(?:09|02|06)\.json$/.test(path)
  if (
    !ok ||
    !dest.startsWith(packets + sep) ||
    !['GET', 'HEAD'].includes(req.method || '') ||
    !statSync(dest, { throwIfNoEntry: false })?.isFile()
  ) {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end('{"error":"unknown profile"}')
    return
  }
  res.writeHead(200, {
    'Cache-Control': 'no-cache',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  if (req.method === 'HEAD') res.end()
  else
    createReadStream(dest)
      .on('error', () => res.destroy())
      .pipe(res)
}
