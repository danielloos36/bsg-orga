import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Modal } from './ui'

const QUICK = ['Denkst du dran? 🙂', 'Gibt’s schon was Neues?', 'Brauchst du Hilfe?', 'Kannst du kurz antworten?']

/**
 * „Anstupsen“: freundliche, gezielte Erinnerung an eine Person (Benachrichtigung + je nach Einstellung Mail).
 * kind: 'task' | 'event', id: ID der Aufgabe bzw. des Termins
 */
export default function NudgeButton({ user, kind, id, compact }) {
  const { memberName } = useAuth()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const name = memberName(user)

  async function send(e) {
    e?.preventDefault()
    setBusy(true)
    const { error } = await supabase.rpc('nudge', { p_user: user, p_kind: kind, p_id: id, p_note: note })
    setBusy(false)
    if (error) return alert(error.message)
    setOpen(false)
    setNote('')
    setDone(true)
    setTimeout(() => setDone(false), 4000)
  }

  if (done) return <span className={'nudge-done' + (compact ? ' compact' : '')}>👋 angestupst</span>

  return (
    <>
      <button type="button" className={compact ? 'icon-btn tiny nudge-btn' : 'btn btn-small btn-ghost nudge-btn'}
        onClick={() => setOpen(true)} title={`${name} anstupsen`} aria-label={`${name} anstupsen`}>
        <span aria-hidden="true">👋</span>{!compact && ' Anstupsen'}
      </button>
      {open && (
        <Modal title={`${name} anstupsen`} onClose={() => setOpen(false)}>
          <form onSubmit={send} className="form">
            <p className="muted small">
              {name} bekommt eine Benachrichtigung (und je nach Einstellung eine Mail), dass du an
              {kind === 'task' ? ' diese Aufgabe' : ' diesen Termin'} erinnerst. Liebevoll gemeint, versteht sich.
            </p>
            <div className="chip-row">
              {QUICK.map((q) => (
                <button type="button" key={q} className={'chip' + (note === q ? ' active' : '')} onClick={() => setNote(note === q ? '' : q)}>{q}</button>
              ))}
            </div>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Eigene kurze Nachricht (optional)" />
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Abbrechen</button>
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Schickt…' : '👋 Anstupsen'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
