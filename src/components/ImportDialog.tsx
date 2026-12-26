import { useState, useRef } from 'react'
import { Check, Download, FileUp, ClipboardPaste, ArrowLeft, Upload, CornerDownRight } from 'lucide-react'
import {
  aimURL,
  termFull,
  type Programme,
  type ImportPackage,
  type Schedule,
  type Profile,
} from '../domain/model'
import { assess, mergeSchedule, sectionMap } from '../domain/planner'
import { parseText, sampleCSV } from '../import/parse'
import { parseFile } from '../import/files'
import { download } from '../domain/export'
import { External, Modal, Segments, Tag } from './common'
type Props = {
  profile: Profile
  programme: Programme
  base: Schedule
  onClose: () => void
  onApply: (s: ImportPackage) => void
  onHelp: () => void
  onReset?: () => void
}
export function ImportDialog({ profile, programme, base, onClose, onApply, onHelp, onReset }: Props) {
  const [tab, setTab] = useState('paste'),
    [pasted, setPasted] = useState(''),
    [msg, setMsg] = useState(''),
    [drag, setDrag] = useState(false),
    [busy, setBusy] = useState(false)
  const [packet, setPacket] = useState<ImportPackage>()
  const [older, setOlder] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const term = base.term
  const validate = async (file?: File) => {
    setMsg('')
    setBusy(true)
    setOlder(false)
    try {
      const next = file ? await parseFile(file, term, programme) : parseText(pasted, term, programme)
      if (!next.courses.length) throw Error('未找到可导入的课程。')
      mergeSchedule(base, next)
      setPacket(next)
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  const input = packet?.courses.flatMap((c) => c.sections) ?? []
  const existing = sectionMap(base)
  const replaced = input.filter((s) => existing.has(s.crn))
  const check = input.filter((s) => assess(s, profile, programme).blocked.length > 0)
  const dated = replaced.filter((s) => {
    const ref = existing.get(s.crn)!.section.asOf
    return ref && (!s.asOf || s.asOf < ref)
  })
  const selectable = input.length - check.length
  return (
    <Modal
      title={packet ? '确认本机导入' : '导入课程'}
      subtitle={programme.name + ' · ' + profile.registration + ' · ' + termFull(term)}
      onClose={onClose}
      footer={
        packet ? (
          <>
            <button
              className="soft"
              onClick={() => {
                setPacket(undefined)
                setMsg('')
              }}
            >
              <ArrowLeft size={16} />
              返回
            </button>
            <button
              className="primary"
              disabled={!selectable || !!(dated.length && !older)}
              onClick={() => onApply(packet)}
            >
              <Check size={17} />
              确认导入
            </button>
          </>
        ) : (
          <>
            <button className="text-btn accent" onClick={onHelp}>
              查看导入指南
            </button>
            {tab === 'paste' ? (
              <button className="primary" disabled={!pasted.trim() || busy} onClick={() => validate()}>
                识别课程
                <CornerDownRight size={16} />
              </button>
            ) : (
              <button className="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
                <FileUp size={16} />
                选择文件
              </button>
            )}
          </>
        )
      }
    >
      {packet ? (
        <div>
          <div className="detail-stats">
            <span>
              课程<b>{packet.courses.length}</b>
            </span>
            <span>
              班次<b>{input.length}</b>
            </span>
            <span>
              待更新<b>{replaced.length}</b>
            </span>
            <span>
              匹配条件<b>{selectable}</b>
            </span>
          </div>
          <div className="soft-box">
            <p>按学期和 CRN 更新已有班次，保留其余班次。导入只对本机当前专业生效。</p>
            {check.length > 0 && (
              <p className="warning">{check.length} 个班次与当前专业或分流限制不符，课程库会自动隐藏。</p>
            )}
            {input.some((s) => s.seatsOnly) && (
              <p>本批未提供时间列。已有班次将保留原上课安排，新班次显示时间待定。</p>
            )}
            {input.some((s) => s.available == null) && <p>缺少余位的记录将显示为未知。</p>}
            {dated.length > 0 && (
              <label className="check-line warning">
                <input type="checkbox" checked={older} onChange={(e) => setOlder(e.target.checked)} />
                仍覆盖 {dated.length} 个时间更早或时间未知的快照
              </label>
            )}
          </div>
          {packet.courses.slice(0, 60).map((c) => (
            <div className="pool-row" key={c.code}>
              <span>
                <b>{c.code}</b>
                <small>{c.title}</small>
              </span>
              <Tag tone="blue">{c.sections.length} 班</Tag>
            </div>
          ))}
          {packet.courses.length > 60 && <p>另有 {packet.courses.length - 60} 门课。</p>}
          {!selectable && (
            <p role="alert" className="warning">
              未找到匹配班次，请检查当前专业、层级和分流设置。
            </p>
          )}
        </div>
      ) : (
        <>
          <Segments
            label="导入方式"
            options={[
              [
                'paste',
                <>
                  <ClipboardPaste size={16} />
                  粘贴内容
                </>,
              ],
              [
                'file',
                <>
                  <Upload size={16} />
                  上传文件
                </>,
              ],
            ]}
            value={tab}
            onChange={(v) => {
              setTab(v)
              setMsg('')
            }}
          />
          {tab === 'paste' ? (
            <div className="form-stack">
              <p className="secondary small">
                在 <External href={aimURL}>AIMS</External> 的 Master Class Schedule
                点进课号，复制含课程名、CRN 和班次的详情整页。也可以粘贴带表头的 Excel 行。
              </p>
              <textarea
                aria-label="粘贴课程数据"
                data-autofocus
                rows={7}
                placeholder="在这里粘贴 AIMS 详情或带表头的课程表格…"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
            </div>
          ) : (
            <div>
              <input
                type="file"
                hidden
                accept=".csv,.txt,.tsv,.json,.xlsx"
                ref={fileRef}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) validate(f)
                }}
              />
              <button
                className={'dropzone ' + (drag ? 'drag' : '')}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDrag(true)
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDrag(false)
                  if (e.dataTransfer.files[0]) validate(e.dataTransfer.files[0])
                }}
                onClick={() => fileRef.current?.click()}
              >
                <FileUp size={34} />
                <b>拖入课表文件或点击选择</b>
                <span>Excel (.xlsx)、CSV、TSV、TXT 或专业 JSON 包</span>
                <small>单个文件最多 8 MB</small>
              </button>
            </div>
          )}
          {msg && (
            <p role="alert" className="notice red">
              {msg}
            </p>
          )}
          <div className="row wrap spread import-links">
            <a
              className="text-btn accent"
              href={import.meta.env.BASE_URL + 'section-template.xlsx'}
              download="CityU_班次导入模板.xlsx"
            >
              <Download size={15} />
              Excel 模板
            </a>
            <button
              className="text-btn accent"
              onClick={() =>
                download(
                  new Blob([sampleCSV(term)], { type: 'text/csv;charset=utf-8' }),
                  'CityU-' + term + '-课程导入模板.csv',
                )
              }
            >
              <Download size={15} />
              CSV 模板
            </button>
            {onReset && (
              <button className="text-btn danger" onClick={onReset}>
                撤销本学期个人导入
              </button>
            )}
          </div>
          <p className="tiny secondary">仅在本机识别，不会上传。请勿粘贴账号、密码、验证码或个人成绩。</p>
        </>
      )}
    </Modal>
  )
}
