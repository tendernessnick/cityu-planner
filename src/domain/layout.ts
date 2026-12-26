import { dayKeys, type Item, type Meeting } from './model'
import { happens, isScheduled, minute } from './time'
export type Block = {
  item: Item
  day: number
  start: number
  end: number
  meetings: Meeting[]
  column: number
  columns: number
  preview: boolean
}
export function arrange(items: Item[], week: string, preview?: Item): Block[] {
  const blocks: Block[] = []
  for (const item of preview ? [...items, preview] : items) {
    for (const m of item.section.meetings) {
      if (!isScheduled(m)) continue
      for (const d of m.days) {
        if (!happens(m, d, week)) continue
        const day = dayKeys.indexOf(d),
          start = minute(m.start),
          end = minute(m.end)
        // Exact same meeting time in two date ranges occupies one visual slot.
        const same = blocks.find(
          (x) => x.item === item && x.day === day && x.start === start && x.end === end,
        )
        if (same) {
          same.meetings.push(m)
          continue
        }
        blocks.push({
          day,
          start,
          end,
          meetings: [m],
          item,
          column: 0,
          columns: 1,
          preview: item === preview,
        })
      }
    }
  }
  for (let day = 0; day < 7; day++) {
    const list = blocks.filter((x) => x.day === day).sort((a, b) => a.start - b.start || b.end - a.end)
    let cluster: Block[] = [],
      cols: number[] = []
    for (const block of list) {
      if (cols.every((t) => t <= block.start)) {
        cluster = []
        cols = []
      }
      let column = cols.findIndex((end) => end <= block.start)
      if (column < 0) column = cols.length
      block.column = column
      cols[column] = block.end
      cluster.push(block)
      for (const e of cluster) e.columns = cols.length
    }
  }
  return blocks
}
