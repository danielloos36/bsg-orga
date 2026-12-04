import { useLayoutEffect, useRef, useState } from 'react'
import { supabase, save } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtAgo } from '../lib/format'
import RichText, { findMentions } from './RichText'
import { Avatar } from './ui'
import { At, CheckSquare, Tasks, Trash } from './Icons'

const CHECK_LINE = /^(\s*)[-*] \[[ xX]\] /

/**
 * Kommentare mit @Erwähnungen und Checklisten.
 * table: 'task_comments' | 'event_comments', column: 'task_id' | 'event_id'
 * onMakeTask(kommentar): optional, zeigt „Aufgabe daraus machen“
 */
export default function CommentThread({ table, column, parentId, comments, reload, onMakeTask, placeholder = 'Kommentar schreiben…' }) {
  const { userId, members, memberName } = useAuth()
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [query, setQuery] = useState(null) // aktuelles @Suchwort oder null
  const ta = useRef(null)
  const pendingCaret = useRef(null)

  // Cursor direkt nach dem Einfügen setzen (bevor weitergetippt werden kann)
  useLayoutEffect(() => {
    const c = pendingCaret.current
    if (c === null) return
    pendingCaret.current = null
    ta.current.focus()
    ta.current.setSelectionRange(c, c)
    updateQuery(body, c)
  }, [body])

  const sorted = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const suggestions = query === null ? [] : members
    .filter((m) => m.id !== userId && m.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 6)

  function updateQuery(text, caret) {
    const m = text.slice(0, caret).match(/(^|\s)@([^\s@]*)$/)
    setQuery(m ? m[2] : null)
  }

  function onChange(e) {
    setBody(e.target.value)
    updateQuery(e.target.value, e.target.selectionStart)
  }

  /** Text an der Cursor-Position einfügen bzw. ersetzen */
  function insert(text, replaceBefore = 0) {
    const el = ta.current
    const start = el.selectionStart - replaceBefore
    const next = body.slice(0, start) + text + body.slice(el.selectionEnd)
    pendingCaret.current = start + text.length
    setBody(next)
  }

  // Buttons unter dem Textfeld sollen den Fokus (und damit Cursor + Vorschlagsliste) nicht wegnehmen
  const keepFocus = (e) => e.preventDefault()

  function pickMember(m) {
    insert(`@${m.name} `, query.length + 1)
    setQuery(null)
  }

  function startMention() {
    const el = ta.current
    const before = body.slice(0, el.selectionStart)
    insert(before && !/\s$/.test(before) ? ' @' : '@')
  }

  function startChecklist() {
    const el = ta.current
    const before = body.slice(0, el.selectionStart)
    insert((before && !before.endsWith('\n') ? '\n' : '') + '- [ ] ')
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) return send(e)
    if (e.key === 'Enter' && suggestions.length) { e.preventDefault(); return pickMember(suggestions[0]) }
    if (e.key === 'Escape') setQuery(null)
    // In einer Checkliste: Enter beginnt den nächsten Punkt, Enter auf leerem Punkt beendet die Liste
    if (e.key === 'Enter' && !e.shiftKey) {
      const el = e.target
      const lineStart = body.lastIndexOf('\n', el.selectionStart - 1) + 1
      const line = body.slice(lineStart, el.selectionStart)
      const m = line.match(CHECK_LINE)
      if (!m) return
      e.preventDefault()
      if (line.trim().match(/^[-*] \[[ xX]\]$/)) {
        const next = body.slice(0, lineStart) + body.slice(el.selectionStart)
        pendingCaret.current = lineStart
        setBody(next)
      } else {
        insert('\n' + m[1] + '- [ ] ')
      }
    }
  }

  async function send(e) {
    e.preventDefault()
    const text = body.trim()
    if (!text) return
    setSending(true)
    const ok = await save(supabase.from(table).insert({ [column]: parentId, body: text, mentions: findMentions(text, members) }))
    setSending(false)
    if (ok) {
      setBody('')
      setQuery(null)
      reload()
    }
  }

  async function remove(c) {
    if (!confirm('Kommentar löschen?')) return
    if (await save(supabase.from(table).delete().eq('id', c.id))) reload()
  }

  async function toggle(c, line) {
    const { error } = await supabase.rpc('toggle_checklist', { p_table: table, p_id: c.id, p_line: line })
    if (error) alert('Das hat leider nicht geklappt:\n' + error.message)
    reload()
  }

  return (
    <>
      <div className="comments">
        {sorted.map((c) => (
          <div key={c.id} className={'comment' + (c.mentions?.includes(userId) ? ' comment-mentions-me' : '')}>
            <Avatar id={c.author_id} name={memberName(c.author_id)} size={30} />
            <div className="comment-body">
              <div className="comment-head">
                <strong>{memberName(c.author_id)}</strong>
                <span className="muted small">{fmtAgo(c.created_at)}</span>
                <span className="comment-actions">
                  {onMakeTask && (
                    <button className="icon-btn tiny" onClick={() => onMakeTask(c)} aria-label="Aufgabe daraus machen" title="Aufgabe daraus machen">
                      <Tasks width={15} height={15} />
                    </button>
                  )}
                  {c.author_id === userId && (
                    <button className="icon-btn tiny" onClick={() => remove(c)} aria-label="Kommentar löschen"><Trash width={14} height={14} /></button>
                  )}
                </span>
              </div>
              <RichText text={c.body} onToggle={(line) => toggle(c, line)} />
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={send} className="composer">
        {suggestions.length > 0 && (
          <div className="mention-list" role="listbox">
            {suggestions.map((m) => (
              <button type="button" key={m.id} className="mention-option" onMouseDown={keepFocus} onClick={() => pickMember(m)}>
                <Avatar id={m.id} name={m.name} size={24} /> {m.name}
              </button>
            ))}
          </div>
        )}
        <textarea ref={ta} value={body} onChange={onChange} onKeyDown={onKeyDown} rows={3} placeholder={placeholder}
          onClick={(e) => updateQuery(body, e.target.selectionStart)} onBlur={() => setQuery(null)} />
        <div className="composer-bar">
          <button type="button" className="btn btn-small btn-ghost" onMouseDown={keepFocus} onClick={startMention} title="Jemanden erwähnen">
            <At width={16} height={16} /> Erwähnen
          </button>
          <button type="button" className="btn btn-small btn-ghost" onMouseDown={keepFocus} onClick={startChecklist} title="Checkliste einfügen">
            <CheckSquare width={16} height={16} /> Liste
          </button>
          <button className="btn btn-primary btn-small ml-auto" disabled={sending || !body.trim()}>Senden</button>
        </div>
      </form>
    </>
  )
}
