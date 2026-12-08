import { useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import { Avatar } from './ui'
import { At, CheckSquare } from './Icons'

const LIST_LINE = /^(\s*)([-*•] \[[ xX]\] |[-*•] )/
const EMPTY_ITEM = /^\s*[-*•] (\[[ xX]\] )?$/

/**
 * Textfeld für Kommentare mit Formatierung, @Erwähnungen, Listen und Einrückungen.
 * Formatierung wird als Text gespeichert (**fett**, *kursiv*, __unterstrichen__, ~~durchgestrichen~~,
 * „- “ für Aufzählungen, „- [ ] “ für Checklisten, 2 Leerzeichen pro Einrückung).
 */
export default function CommentEditor({ initial = '', onSubmit, onCancel, submitLabel = 'Senden', placeholder, autoFocus, rows = 3 }) {
  const { userId, members } = useAuth()
  const [body, setBody] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState(null) // aktuelles @Suchwort oder null
  const ta = useRef(null)
  const pendingSel = useRef(null)

  // Auswahl/Cursor nach einer Änderung setzen (bevor weitergetippt werden kann)
  useLayoutEffect(() => {
    const sel = pendingSel.current
    if (!sel) return
    pendingSel.current = null
    ta.current.focus()
    ta.current.setSelectionRange(sel[0], sel[1])
    updateQuery(body, sel[1])
  }, [body])

  useLayoutEffect(() => {
    if (autoFocus && ta.current) {
      const end = ta.current.value.length
      ta.current.focus()
      ta.current.setSelectionRange(end, end)
    }
  }, [autoFocus])

  const suggestions = query === null ? [] : members
    .filter((m) => m.id !== userId && m.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 6)

  function updateQuery(text, caret) {
    const m = text.slice(0, caret).match(/(^|\s)@([^\s@]*)$/)
    setQuery(m ? m[2] : null)
  }

  function change(next, selStart, selEnd = selStart) {
    pendingSel.current = [selStart, selEnd]
    setBody(next)
  }

  /** Text an der Cursor-Position einfügen bzw. ersetzen */
  function insert(text, replaceBefore = 0) {
    const el = ta.current
    const start = el.selectionStart - replaceBefore
    change(body.slice(0, start) + text + body.slice(el.selectionEnd), start + text.length)
  }

  /** Markierten Text formatieren (oder Formatierung entfernen, wenn sie schon da ist) */
  function wrap(mark) {
    const el = ta.current
    const s = el.selectionStart
    const e = el.selectionEnd
    const n = mark.length
    if (body.slice(s - n, s) === mark && body.slice(e, e + n) === mark) {
      return change(body.slice(0, s - n) + body.slice(s, e) + body.slice(e + n), s - n, e - n)
    }
    const sel = body.slice(s, e)
    // Leerzeichen am Rand der Auswahl bleiben außerhalb, sonst greift die Formatierung nicht
    const lead = sel.match(/^\s*/)[0].length
    const trail = sel.match(/\s*$/)[0].length
    const a = s + lead
    const b = Math.max(a, e - trail)
    change(body.slice(0, a) + mark + body.slice(a, b) + mark + body.slice(b), a + n, b + n)
  }

  /** Alle markierten Zeilen umbauen: fn(zeile) → neue Zeile */
  function mapLines(fn) {
    const el = ta.current
    const start = body.lastIndexOf('\n', el.selectionStart - 1) + 1
    let end = body.indexOf('\n', el.selectionEnd)
    if (end === -1) end = body.length
    const block = body.slice(start, end).split('\n').map(fn).join('\n')
    const caretOnly = el.selectionStart === el.selectionEnd
    if (caretOnly) {
      const lineEndDelta = block.length - (end - start)
      change(body.slice(0, start) + block + body.slice(end), el.selectionEnd + lineEndDelta)
    } else {
      change(body.slice(0, start) + block + body.slice(end), start, start + block.length)
    }
  }

  const indent = () => mapLines((l) => '  ' + l)
  const outdent = () => mapLines((l) => l.replace(/^( {1,2}|\t)/, ''))
  const toggleList = (marker) => mapLines((l) => {
    const m = l.match(LIST_LINE)
    if (m && m[2].includes('[') === marker.includes('[')) return m[1] + l.slice(m[0].length) // gleiche Listenart → entfernen
    if (m) return m[1] + marker + l.slice(m[0].length)
    const sp = l.match(/^\s*/)[0]
    return sp + marker + l.slice(sp.length)
  })

  // Buttons sollen den Fokus (und damit Cursor + Vorschlagsliste) nicht wegnehmen
  const keepFocus = (e) => e.preventDefault()

  function pickMember(m) {
    insert(`@${m.name} `, query.length + 1)
    setQuery(null)
  }

  function startMention() {
    const before = body.slice(0, ta.current.selectionStart)
    insert(before && !/\s$/.test(before) ? ' @' : '@')
  }

  function onKeyDown(e) {
    const mod = e.metaKey || e.ctrlKey
    if (e.key === 'Enter' && mod) return submit(e)
    if (e.key === 'Enter' && suggestions.length) { e.preventDefault(); return pickMember(suggestions[0]) }
    if (e.key === 'Escape') {
      if (query !== null) return setQuery(null)
      if (onCancel) { e.preventDefault(); return onCancel() }
    }
    if (mod && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
      e.preventDefault()
      return wrap({ b: '**', i: '*', u: '__' }[e.key.toLowerCase()])
    }
    if (e.key === 'Tab' && !suggestions.length) {
      e.preventDefault()
      return e.shiftKey ? outdent() : indent()
    }
    // In einer Liste: Enter beginnt den nächsten Punkt, Enter auf leerem Punkt beendet die Liste
    if (e.key === 'Enter' && !e.shiftKey) {
      const el = e.target
      const lineStart = body.lastIndexOf('\n', el.selectionStart - 1) + 1
      const line = body.slice(lineStart, el.selectionStart)
      const m = line.match(LIST_LINE)
      if (!m) return
      e.preventDefault()
      if (EMPTY_ITEM.test(line)) {
        change(body.slice(0, lineStart) + body.slice(el.selectionStart), lineStart)
      } else {
        insert('\n' + m[1] + m[2].replace(/\[[xX]\]/, '[ ]'))
      }
    }
  }

  async function submit(e) {
    e.preventDefault()
    const text = body.replace(/\s+$/, '')
    if (!text.trim() || busy) return
    setBusy(true)
    const ok = await onSubmit(text)
    setBusy(false)
    if (ok && !initial) {
      setBody('')
      setQuery(null)
    }
  }

  const tool = (label, title, onClick, cls = '') => (
    <button type="button" className={'fmt-btn ' + cls} title={title} aria-label={title} onMouseDown={keepFocus} onClick={onClick}>{label}</button>
  )

  return (
    <form onSubmit={submit} className={'composer' + (initial ? ' composer-edit' : '')}>
      {suggestions.length > 0 && (
        <div className="mention-list" role="listbox">
          {suggestions.map((m) => (
            <button type="button" key={m.id} className="mention-option" onMouseDown={keepFocus} onClick={() => pickMember(m)}>
              <Avatar id={m.id} name={m.name} size={24} /> {m.name}
            </button>
          ))}
        </div>
      )}
      <div className="fmt-bar" role="toolbar" aria-label="Formatierung">
        {tool(<b>B</b>, 'Fett (⌘B)', () => wrap('**'))}
        {tool(<i>I</i>, 'Kursiv (⌘I)', () => wrap('*'))}
        {tool(<u>U</u>, 'Unterstrichen (⌘U)', () => wrap('__'))}
        {tool(<s>S</s>, 'Durchgestrichen', () => wrap('~~'))}
        <span className="fmt-sep" />
        {tool(<span className="fmt-dot">•</span>, 'Aufzählung', () => toggleList('- '))}
        {tool(<CheckSquare width={16} height={16} />, 'Checkliste', () => toggleList('- [ ] '))}
        {tool(<span aria-hidden="true">⇤</span>, 'Ausrücken (⇧Tab)', outdent)}
        {tool(<span aria-hidden="true">⇥</span>, 'Einrücken (Tab)', indent)}
        <span className="fmt-sep" />
        {tool(<At width={16} height={16} />, 'Jemanden erwähnen', startMention)}
      </div>
      <textarea ref={ta} value={body} rows={rows} placeholder={placeholder}
        onChange={(e) => { setBody(e.target.value); updateQuery(e.target.value, e.target.selectionStart) }}
        onKeyDown={onKeyDown}
        onClick={(e) => updateQuery(body, e.target.selectionStart)} onBlur={() => setQuery(null)} />
      <div className="composer-bar">
        <span className="muted small composer-tip">⌘/Strg + Enter zum {initial ? 'Speichern' : 'Senden'}</span>
        {onCancel && <button type="button" className="btn btn-small btn-ghost ml-auto" onClick={onCancel}>Abbrechen</button>}
        <button className={'btn btn-primary btn-small' + (onCancel ? '' : ' ml-auto')} disabled={busy || !body.trim()}>
          {busy ? 'Speichert…' : submitLabel}
        </button>
      </div>
    </form>
  )
}
