import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
const modules = ['react', 'react-dom', 'scheduler', 'lucide-react', 'papaparse', 'fflate', 'idb-keyval']
const notices = modules.map((name) => {
  const dir = resolve('node_modules', name)
  const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
  const licence = readdirSync(dir).find((s) => /^licen[sc]e(\.md|\.txt)?$/i.test(s))
  if (!licence) throw Error('请核对第三方组件许可文件 ' + name)
  return name + ' ' + pkg.version + '\n\n' + readFileSync(resolve(dir, licence), 'utf8').trim()
})
writeFileSync('public/third-party.txt', notices.join('\n\n--------------------\n\n') + '\n')
