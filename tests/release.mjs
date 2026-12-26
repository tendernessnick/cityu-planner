/** Reopen both zip files, verify the release manifest, and run the unpacked launcher in an isolated directory. */
import { unzipSync } from 'fflate'
import { resolve, dirname, sep } from 'node:path'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { setTimeout as wait } from 'node:timers/promises'
const work = resolve(process.env.CITYU_DATA_HOME || '../开发资料')
const folder = resolve(work, '发布'),
  report = JSON.parse(await readFile(resolve(folder, '当前版本.json'), 'utf8'))
const m = JSON.parse(await readFile(resolve(folder, report.version, '文件清单.json'), 'utf8'))
const dest = resolve(work, '缓存/解压复测', report.version)
const byName = new Map(m.map((e) => [e.key, e]))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
for (const file of [report.cloud, report.offline]) {
  const data = await readFile(resolve(folder, file.name + '.zip'))
  assert.equal(hash(data), file.sha256)
  const entries = unzipSync(data)
  assert.equal(Object.keys(entries).length, file.count)
  for (const [key, bytes] of Object.entries(entries)) {
    const siteKey = key.replace(/^CityUPlanner\/dist\//, '')
    if (file.name === report.cloud.name || key.startsWith('CityUPlanner/dist/'))
      assert.equal(hash(bytes), byName.get(siteKey)?.sha256)
    if (file.name === report.offline.name) {
      const path = resolve(dest, key)
      assert.ok(path.startsWith(dest + sep))
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, bytes)
    }
  }
}
const port = 47928
const proc = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: resolve(dest, 'CityUPlanner'),
  env: { ...process.env, CITYU_PORT: String(port) },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
})
const base = 'http://127.0.0.1:' + port + '/'
let browser
try {
  await Promise.race([
    once(proc.stdout, 'data'),
    once(proc, 'exit').then(() => {
      throw Error('本机服务未启动')
    }),
    wait(7000, undefined, { ref: false }).then(() => {
      throw Error('启动超时')
    }),
  ])
  for (let i = 0; i < m.length; i += 8)
    await Promise.all(
      m.slice(i, i + 8).map(async (f) => {
        const response = await fetch(base + f.key)
        assert.equal(response.status, 200, f.key)
        assert.equal(hash(Buffer.from(await response.arrayBuffer())), f.sha256, f.key)
      }),
    )
  browser = await chromium.launch({ headless: true, channel: 'msedge' })
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, locale: 'zh-CN' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base)
  await page.locator('.programme-row').first().waitFor()
  await page.locator('.programme-row').filter({ hasText: 'MSAIB' }).first().click()
  await page.locator('.course-trigger').filter({ hasText: 'IS6423' }).click()
  await page.getByRole('button', { name: '加入 IS6423 S01' }).click()
  await page.locator('.block').first().waitFor()
  await page.reload()
  await page.locator('.block').first().waitFor()
  assert.equal(await page.locator('.block').count(), 1)
  assert.deepEqual(errors, [])
  const status = {
    version: report.version,
    files: m.length,
    passed: true,
    profiles: m.filter((x) => x.key.startsWith('profiles/')).length,
    app: 'Edge / IS6423 S01 / reload',
  }
  await mkdir(resolve(work, '验收'), { recursive: true })
  await writeFile(resolve(work, '验收/发布包解压核验.json'), JSON.stringify(status, null, 2))
  console.log(status)
} finally {
  await browser?.close()
  proc.kill()
}
