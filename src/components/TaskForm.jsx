import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase, save, unwrap } from '../lib/supabase'
import { useQuery } from '../lib/hooks'
import { TASK_STATUS, fmtDate } from '../lib/format'
import { Field, Modal } from './ui'

/** defaults: Vorbelegung für neue Aufgaben, z.B. { event_id, title, description, assignee_id } */
export default function TaskForm({ task, defaultAssignee = '', defaults = {}, onClose, onSaved }) {
  const { members, userId } = useAuth()
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    title: task?.title ?? defaults.title ?? '',
    description: task?.description ?? defaults.description ?? '',
    assignee_id: task?.assignee_id ?? defaults.assignee_id ?? defaultAssignee,
    event_id: task?.event_id ?? defaults.event_id ?? '',
    due_date: task?.due_date ?? '',
    status: task?.status ?? 'open',
  })
  const { data: events } = useQuery(async () =>
    unwrap(await supabase.from('events').select('id, title, starts_at')
      .gte('starts_at', new Date(Date.now() - 30 * 86400000).toISOString()).order('starts_at')))
  // Der aktuell zugeordnete Termin soll auch dann wählbar bleiben, wenn er älter ist
  const eventOptions = events && form.event_id && !events.some((e) => e.id === form.event_id)
    ? [{ id: form.event_id, title: 'Bisheriger Termin', starts_at: null }, ...events]
    : events ?? []
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    const payload = {
      ...form,
      title: form.title.trim(),
      assignee_id: form.assignee_id || null,
      due_date: form.due_date || null,
      event_id: form.event_id || null,
    }
    const query = task
      ? supabase.from('tasks').update(payload).eq('id', task.id)
      : supabase.from('tasks').insert(payload)
    const res = await save(query.select().single())
    setBusy(false)
    if (res) {
      onSaved?.(res)
      onClose()
    }
  }

  return (
    <Modal title={task ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Was ist zu tun?">
          <input value={form.title} onChange={set('title')} required autoFocus placeholder="z.B. Proberaum für Samstag buchen" />
        </Field>
        <Field label="Details">
          <textarea value={form.description} onChange={set('description')} rows={4} placeholder="Optional" />
        </Field>
        <div className="form-row">
          <Field label="Zuständig">
            <select value={form.assignee_id} onChange={set('assignee_id')}>
              <option value="">Nicht zugeteilt</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}{m.id === userId ? ' (ich)' : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Fällig am">
            <input type="date" value={form.due_date} onChange={set('due_date')} />
          </Field>
        </div>
        {eventOptions.length > 0 && (
          <Field label="Gehört zu Termin" hint="Optional, z.B. „Wer macht was“ für einen Gig">
            <select value={form.event_id} onChange={set('event_id')}>
              <option value="">Kein Termin</option>
              {eventOptions.map((e) => (
                <option key={e.id} value={e.id}>{e.title}{e.starts_at ? ` · ${fmtDate(e.starts_at)}` : ''}</option>
              ))}
            </select>
          </Field>
        )}
        {task && (
          <Field label="Status">
            <select value={form.status} onChange={set('status')}>
              {Object.entries(TASK_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Speichert…' : 'Speichern'}</button>
        </div>
      </form>
    </Modal>
  )
}
