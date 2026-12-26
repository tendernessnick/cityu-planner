/** Public builds check the distributable data. Maintainers also reconcile against their source bank. */
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { readdirSync } from 'node:fs'
import { packets, readJSON, root, useSnapshot } from './paths'
import { programmePath } from '../src/domain/distribution'
import { checkSection, cleanMeeting } from '../src/domain/section'
import { sectionMap } from '../src/domain/planner'
import type { ImportPackage, Programme } from '../src/domain/model'
import type { Directory } from '../src/domain/storage'

if (!useSnapshot) {
  await import('./audit')
} else {
  const dir = readJSON<Directory>(resolve(root, 'public/data/directory.json'))
  const files = new Set<string>()
  const bySection = new Map<string, string>()
  const curricula = new Map<string, Programme>()
  assert.ok(dir.programmes.length && dir.terms.length)
  assert.ok([...dir.programmes, ...dir.upcoming].every((p) => p.type === 'taught' && !p.courses.length))
  for (const p of dir.programmes) {
    for (const term of dir.terms) {
      const key = programmePath(p, term)
      assert.match(key, /^v1\/20\d\d\/[A-Z0-9_-]+\/20\d\d(?:02|06|09)\.json$/)
      assert.ok(!files.has(key), key)
      files.add(key)
      const pkg = readJSON<ImportPackage>(resolve(packets, key))
      assert.equal(pkg.schema, 'cityu.schedule/v1')
      assert.equal(pkg.term, term)
      assert.equal(pkg.programme?.id, p.id)
      assert.equal(pkg.programme?.type, 'taught')
      assert.equal(pkg.programme?.cohort, dir.year)
      assert.ok(pkg.programme)
      if (curricula.has(p.id)) assert.deepEqual(pkg.programme, curricula.get(p.id))
      else curricula.set(p.id, pkg.programme)
      const all = sectionMap(pkg)
      assert.equal(all.size, pkg.courses.flatMap((c) => c.sections).length)
      for (const [crn, { course, section }] of all) {
        checkSection(section)
        assert.ok(section.level.split(/\s+/).includes('P'))
        for (const m of section.meetings) assert.deepEqual(cleanMeeting(m), m)
        const id = term + '-' + crn
        const row = JSON.stringify([course.code, section])
        if (bySection.has(id)) assert.equal(bySection.get(id), row, id)
        else bySection.set(id, row)
      }
    }
  }
  const actual = readdirSync(packets, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.replaceAll('\\', '/'))
  assert.deepEqual(actual.sort(), [...files].sort())
  console.log('分发快照检查通过', {
    programmes: curricula.size,
    packets: files.size,
    sections: bySection.size,
  })
  console.log('公开仓库不含维护端原始资料，本次未重新比对 AIMS 原表。')
}
