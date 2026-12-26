import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { raw, bank, readJSON } from '../scripts/paths'
import {
  visibleCourse,
  visibleDirectory,
  visibleRequirements,
  visibleIndex,
} from '../scripts/collect/visible'
import { parseAimsTable, type RawDetail } from '../src/domain/section'
import { type Schedule } from '../src/domain/model'
import { buildCatalogue, type CatalogueSnapshot } from '../scripts/catalogues'
import { isolate } from '../src/domain/distribution'
import { makeCandidates } from '../src/domain/planner'
const b = await chromium.launch({ headless: true, channel: 'msedge' })
const page = await b.newPage()
const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const tr = (row: string[]) =>
  '<tr>' + row.map((x) => '<td>' + esc(x).replaceAll('\n', '<br>') + '</td>').join('') + '</tr>'
try {
  const source = readJSON<CatalogueSnapshot>(resolve(raw, 'catalogue-202627.json'))
  const src = source.programmes.filter(
    (a) => a.href.endsWith('/MSAIB.htm') || a.href.endsWith('/MSDS1.htm'),
  )
  // Local HTML constructed strictly from the saved academic fields, with both external and nested headings.
  await page.setContent(
    '<table>' +
      src
        .map(
          (x) =>
            '<tr><th>' +
            esc(x.school) +
            '</th></tr><tr><td>' +
            esc(x.unit) +
            '</td><td></td><td><a href="' +
            x.href +
            '">' +
            esc(x.title).replace('\n', '<br>') +
            '</a></td></tr>',
        )
        .join('') +
      '</table>',
  )
  const programmes = await visibleDirectory(page)
  assert.equal(programmes.length, 2)
  const labels = readJSON<Record<string, { headings: string[]; codes: string[] }[]>>(
    resolve(raw, 'catalogue-groups-202627.json'),
  )
  for (const p of programmes) {
    const id = p.href.split('/').at(-1)!.split('.')[0]
    const tables = labels[id].map((g) => {
      const rows = g.codes.map((k) => source.pgDetails[id].rows.find((row) => row[0] === k)!)
      return (
        '<tr><td>' +
        g.headings
          .filter((t) => !t.includes('Programme Requirements'))
          .map(esc)
          .join('<br>') +
        '<table>' +
        tr(['Course Code', 'Course Title', 'Credit Units', 'Remarks']) +
        rows.map(tr).join('') +
        '</table></td></tr>'
      )
    })
    await page.setContent(
      '<p>Credit Units Required for Graduation</p><p>30</p><table><tr><td>Programme Requirements</td></tr>' +
        tables.join('') +
        '</table>',
    )
    const data = await visibleRequirements(page)
    const profile = buildCatalogue({ programmes: [p], pgDetails: { [id]: data } }, 2026, 'taught')[0]
    assert.equal(profile.courses.length, id === 'MSAIB' ? 22 : 32)
    assert.equal(profile.courses.filter((c) => c.kind === '核心').length, id === 'MSAIB' ? 9 : 5)
    const sched = readJSON<Schedule>(resolve(bank, 'schedule-202702.json'))
    const filtered = isolate(profile, sched)
    const listed = makeCandidates(
      filtered,
      { cohort: 2026, programme: id, registration: id, stream: '', major: '' },
      profile,
    )
    assert.equal(listed.filter((c) => c.sections.length).length, id === 'MSAIB' ? 13 : 14)
  }
  const rawB = readJSON<{ B: Record<string, RawDetail> }>(
    resolve(
      raw,
      existsSync(resolve(raw, 'sections-taught.json')) ? 'sections-taught.json' : 'sections-part1.json',
    ),
  ).B
  const examples = Object.values(rawB).filter((c) => ['AC5512', 'CHEM6128'].includes(c.course))
  assert.equal(examples.length, 2)
  const index = readJSON<{ B: { title: string; courses: string[][]; asOf: string } }>(
    resolve(raw, 'summary-202627.json'),
  ).B
  const data = index.courses.filter((r) => examples.some((c) => c.course === r[1] + r[2]))
  await page.setContent(
    '<h2>' +
      index.title +
      '</h2><p>' +
      index.asOf +
      '</p><table>' +
      data
        .map(
          (r) =>
            '<tr>' +
            r
              .map((v, i) =>
                [1, 2, 3].includes(i)
                  ? '<td><a href="?term=202702&amp;subj=' +
                    r[1] +
                    '&amp;crse=' +
                    r[2] +
                    '">' +
                    esc(v) +
                    '</a></td>'
                  : '<td>' + esc(v) + '</td>',
              )
              .join('') +
            '</tr>',
        )
        .join('') +
      '</table>',
  )
  const current = await visibleIndex(page)
  assert.equal(current.rows.length, 2)
  assert.equal(current.asOf, index.asOf)
  for (const c of examples) {
    await page.setContent(
      '<h2>' +
        index.title +
        '</h2><p>' +
        c.asOf +
        '</p><p>Course : ' +
        c.course +
        ' ' +
        esc(c.title) +
        ' [ Click here for course catalogue ]</p><p>Pre-requisites/precursors (Students should ensure they fulfill the pre-requisites/precursors requirement prior to adding a course.):</p><p>' +
        esc(c.prereq || '') +
        '</p><p>Exclusive Course (Students are restricted from registration in a course when they have earned credits for an exclusive course.):</p><p>' +
        esc(c.exclusive || '') +
        '</p><table>' +
        c.rows.map(tr).join('') +
        '</table>',
    )
    const extracted = await visibleCourse(page)
    assert.equal(extracted.heading, index.title)
    assert.deepEqual(parseAimsTable(extracted), parseAimsTable(c))
  }
  console.log('本地页面回放通过。两专业目录、两类嵌套表头、AIMS 总表和 2 门课程的全部班次与时段匹配。')
} finally {
  await b.close()
}
