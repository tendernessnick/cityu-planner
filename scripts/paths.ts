import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const work = resolve(process.env.CITYU_DATA_HOME || resolve(root, '../开发资料'))
export const raw = resolve(work, '缓存/官网')
export const bank = resolve(work, '缓存/独立数据源')
export const localPackets = resolve(work, '按需课表')
// A clean clone has only the checked-in distribution. Never mix terms from two data sources.
export const useSnapshot = !process.env.CITYU_DATA_HOME && !existsSync(localPackets)
export const packets = useSnapshot ? resolve(root, 'data/profiles') : localPackets
export function readJSON<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
}
export function writeJSON(file: string, value: unknown) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify(value) + '\n')
  renameSync(tmp, file)
}
