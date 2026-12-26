import { useEffect, useRef, type ReactNode } from 'react'
import { X, ExternalLink, ChevronDown, LoaderCircle, ArrowUpFromLine } from 'lucide-react'
import type { Programme } from '../domain/model'
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  subtitle,
  footer,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  subtitle?: ReactNode
  footer?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const el = ref.current!
    const before = document.activeElement as HTMLElement
    el.showModal()
    const focus = el.querySelector<HTMLElement>('[data-autofocus]')
    focus?.focus({ preventScroll: true })
    document.body.classList.add('has-dialog')
    const cancel = (e: Event) => {
      e.preventDefault()
      close.current()
    }
    el.addEventListener('cancel', cancel)
    return () => {
      el.removeEventListener('cancel', cancel)
      el.close()
      if (!document.querySelector('dialog[open]')) document.body.classList.remove('has-dialog')
      before?.focus?.({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'glass modal' + (wide ? ' wide' : '')}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            onClose()
        }
      }}
    >
      <div className="modal-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <div className="secondary subtitle">{subtitle}</div>}
        </div>
        <button className="circle pale" onClick={onClose} aria-label="关闭">
          <X size={19} />
        </button>
      </div>
      <div className="modal-scroll">{children}</div>
      {footer && <div className="modal-footer">{footer}</div>}
    </dialog>
  )
}
export function Segments<T extends string>({
  options,
  value,
  onChange,
  label,
  className = '',
}: {
  options: readonly (readonly [T, ReactNode])[]
  value: T
  onChange: (value: T) => void
  label: string
  className?: string
}) {
  const i = options.findIndex(([k]) => k === value)
  const weights =
    className.includes('core-filter') && options.length === 5 ? [15, 21, 34, 15, 15] : undefined
  const edge = weights?.slice(0, Math.max(0, i)).reduce((a, b) => a + b, 0) ?? 0
  const span = weights?.[Math.max(0, i)] ?? 0
  return (
    <div className={'segments ' + className} role="group" aria-label={label}>
      <span
        className="lens"
        style={{
          width: weights
            ? 'calc((100% - 8px) * ' + span / 100 + ')'
            : 'calc((100% - 8px) / ' + options.length + ')',
          transform: 'translateX(' + (weights ? (edge / span) * 100 : Math.max(0, i) * 100) + '%)',
        }}
      />
      {options.map(([k, v], n) => (
        <button
          key={k}
          style={weights ? { flexGrow: weights[n] } : undefined}
          type="button"
          aria-pressed={k === value}
          onClick={() => onChange(k)}
        >
          {v}
        </button>
      ))}
    </div>
  )
}
export function External({
  href,
  children,
  className = '',
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <a className={'inline-link ' + className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ExternalLink size={14} />
    </a>
  )
}
export function Select({
  label,
  value,
  options,
  onChange,
  className = '',
}: {
  label: string
  value: string
  options: [string, string][]
  onChange: (s: string) => void
  className?: string
}) {
  return (
    <span className={'select ' + className}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </span>
  )
}
export function Loading() {
  return (
    <div className="blank">
      <LoaderCircle size={32} className="spin" />
      <strong>正在读取课表</strong>
    </div>
  )
}
export function Empty({
  children,
  action,
  onAction,
}: {
  children: ReactNode
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="blank">
      {children}
      {action && (
        <button className="soft" onClick={onAction}>
          <ArrowUpFromLine size={16} />
          {action}
        </button>
      )}
    </div>
  )
}
export function Tag({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <span className={'tag ' + tone}>{children}</span>
}
export function SummaryName({ p }: { p: Programme }) {
  return <>{p.name}</>
}
