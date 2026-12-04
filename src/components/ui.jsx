import { useEffect } from 'react'
import { X } from './Icons'

// Avatar-Farben aus der Markenpalette: [Hintergrund, Schrift]
const AVATAR_COLORS = [
  ['#dd9dbe', '#090c06'], // Pink
  ['#bbd8fa', '#090c06'], // Blue
  ['#090c06', '#faf2bd'], // Schwarz
  ['#67002d', '#faf2bd'], // Bordeaux
  ['#a8e0a0', '#090c06'],
]

/** Farbiger Kreis mit Initialen */
export function Avatar({ id, name, size = 32 }) {
  let hash = 0
  for (const c of id ?? '') hash = (hash * 31 + c.charCodeAt(0)) % 9973
  const [bg, fg] = id ? AVATAR_COLORS[hash % AVATAR_COLORS.length] : ['var(--surface-3)', 'var(--muted)']
  const initials = (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
  return (
    <span
      className="avatar"
      title={name}
      style={{ width: size, height: size, fontSize: size * 0.4, background: bg, color: fg }}
    >
      {id ? initials : '–'}
    </span>
  )
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.classList.add('no-scroll')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('no-scroll')
    }
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' modal-wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen"><X /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

/** Segment-Umschalter, z.B. Aktiv / Erledigt / Alle */
export function Segmented({ value, onChange, options }) {
  return (
    <div className="segmented" role="tablist">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v}
          className={value === v ? 'active' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function PageHeader({ title, subtitle, action }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>
}

export function Loading() {
  return <div className="loading"><span /><span /><span /></div>
}

export function ErrorBox({ error }) {
  return <div className="alert alert-error">Fehler beim Laden: {error.message}</div>
}

/** Text mit klickbaren Links und Zeilenumbrüchen */
export function Linkify({ text }) {
  if (!text) return null
  const parts = text.split(/(https?:\/\/[^\s]+)/g)
  return (
    <span className="prewrap">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p)
          ? <a key={i} href={p} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{p}</a>
          : p,
      )}
    </span>
  )
}
