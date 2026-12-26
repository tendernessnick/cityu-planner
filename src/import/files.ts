import { unzipSync, strFromU8 } from 'fflate'
import type { Programme } from '../domain/model'
import { MAX_BYTES, parseRows, parseText } from './parse'
import { clock, dayISO } from '../domain/time'
function matrixFromExcel(input: Uint8Array) {
  let size = 0
  const files = unzipSync(input, {
    filter: (f) => {
      if (!/^xl\/(?:workbook\.xml|sharedStrings\.xml|styles\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name))
        return false
      size += f.originalSize
      if (size > 24 * 1024 * 1024) throw Error('工作簿解压后过大，请只保留有数据的行。')
      return true
    },
  })
  const parser = new DOMParser()
  function xml(name: string) {
    const text = files[name] ? strFromU8(files[name]) : '<empty/>'
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('不支持包含外部实体的工作簿。')
    const doc = parser.parseFromString(text, 'application/xml')
    if (doc.querySelector('parsererror')) throw Error('Excel 内容损坏，请另存为 CSV。')
    return doc
  }
  const table = [...xml('xl/sharedStrings.xml').querySelectorAll('si')].map((n) => n.textContent || '')
  const workbook = xml('xl/workbook.xml')
  const offset = workbook.querySelector('workbookPr')?.getAttribute('date1904') === '1' ? 24107 : 25569
  const styles = xml('xl/styles.xml')
  const formats = new Map(
    [...styles.querySelectorAll('numFmt')].map((el) => [
      el.getAttribute('numFmtId'),
      el.getAttribute('formatCode') ?? '',
    ]),
  )
  const ids = [...styles.querySelectorAll('cellXfs > xf')].map((e) => e.getAttribute('numFmtId') || '0')
  for (const sheet of Object.keys(files)
    .filter((s) => s.startsWith('xl/worksheets/sheet'))
    .sort()) {
    const rows: string[][] = []
    for (const row of xml(sheet).querySelectorAll('sheetData > row')) {
      const cells: string[] = []
      for (const cell of row.querySelectorAll('c')) {
        const k = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
        const col = k ? [...k].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : cells.length
        if (col > 100) continue
        const type = cell.getAttribute('t')
        const v = cell.querySelector('v')?.textContent || ''
        const fmt = ids[Number(cell.getAttribute('s') || 0)] ?? '0',
          pattern = formats.get(fmt) ?? ''
        if (cell.querySelector('f')) throw Error('请将公式转换为值后导入，或另存为 CSV。')
        let text =
          type === 's'
            ? (table[+v] ?? '')
            : type === 'inlineStr'
              ? cell.querySelector('is')?.textContent || ''
              : v
        if (type === 'd' && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
          text =
            v.slice(0, 10) +
            (/h+[:时]/i.test(pattern) || +fmt === 22 || v.slice(11, 16) !== '00:00'
              ? ' ' + v.slice(11, 16)
              : '')
        }
        if ((type === 'n' || !type) && v && Number.isFinite(+v)) {
          if ((+fmt >= 14 && +fmt <= 17) || +fmt === 22 || /y{2}|d{2}/i.test(pattern)) {
            text = dayISO(Math.round(Math.floor(+v) - offset) * 86400000)
            if (+v % 1 > 0) text += ' ' + clock(Math.round((+v % 1) * 1440))
          } else if ((+fmt >= 18 && +fmt <= 21) || /h+[:时]/i.test(pattern))
            text = clock(Math.round((+v % 1) * 1440))
        }
        cells[col] = text
      }
      if (cells.some(Boolean)) rows.push(Array.from(cells, (x) => x ?? ''))
      if (rows.length > 10050) throw Error('请分批导入，每次最多 10000 行。')
    }
    if (rows.some((r) => r.some((v) => /^(CRN|班次编号)$/i.test(v.trim())))) return rows
  }
  throw Error('Excel 中未找到 CRN 表头，请使用课程导入模板。')
}
export async function parseFile(file: File, term: string, programme: Programme) {
  if (file.size > MAX_BYTES) throw Error('单个文件不能超过 8 MB。')
  if (/\.xls$/i.test(file.name)) throw Error('请在 Excel 中另存为 .xlsx 或 UTF-8 CSV。')
  if (/\.xlsx$/i.test(file.name)) {
    const rows = matrixFromExcel(new Uint8Array(await file.arrayBuffer()))
    return parseRows(rows, term)
  }
  return parseText(await file.text(), term, programme)
}
