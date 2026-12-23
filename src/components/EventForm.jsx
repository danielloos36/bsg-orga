import { useState } from 'react'
import { supabase, save } from '../lib/supabase'
import { EVENT_TYPES, PRIORITY, dayKey, fmtTime } from '../lib/format'
import { Field, Modal } from './ui'

const timeOf = (iso) => fmtTime(iso)

export default function EventForm({ event, defaultDate, onClose, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    title: event?.title ?? '',
    type: event?.type ?? 'rehearsal',
    date: event ? dayKey(new Date(event.starts_at)) : defaultDate ?? '',
    start: event && !event.all_day ? timeOf(event.starts_at) : '',
    end: event?.ends_at && !event.all_day ? timeOf(event.ends_at) : '',
    location: event?.location ?? '',
    description: event?.description ?? '',
    priority: event?.priority ?? 'normal',
  })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    const allDay = !form.start
    const starts = new Date(`${form.date}T${form.start || '00:00'}`)
    let ends = null
    if (!allDay && form.end) {
      ends = new Date(`${form.date}T${form.end}`)
      if (ends <= starts) ends.setDate(ends.getDate() + 1) // geht über Mitternacht
    }
    const payload = {
      title: form.title.trim(),
      type: form.type,
      starts_at: starts.toISOString(),
      ends_at: ends ? ends.toISOString() : null,
      all_day: allDay,
      location: form.location.trim(),
      description: form.description,
      priority: form.type === 'deadline' ? 'normal' : form.priority,
    }
    setBusy(true)
    const query = event
      ? supabase.from('events').update(payload).eq('id', event.id)
      : supabase.from('events').insert(payload)
    const res = await save(query.select().single())
    setBusy(false)
    if (res) {
      onSaved?.(res)
      onClose()
    }
  }

  return (
    <Modal title={event ? 'Termin bearbeiten' : 'Neuer Termin'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Titel">
          <input value={form.title} onChange={set('title')} required autoFocus={!event} placeholder="z.B. Probe, Konzert im Club XY" />
        </Field>
        <Field label="Art">
          <div className="chip-row">
            {Object.entries(EVENT_TYPES).map(([v, l]) => (
              <button type="button" key={v} className={`chip type-${v}` + (form.type === v ? ' active' : '')}
                onClick={() => setForm((f) => ({ ...f, type: v }))}>{l}</button>
            ))}
          </div>
        </Field>
        {form.type !== 'deadline' && (
          <Field label="Zu-/Absage nötig?" hint={PRIORITY[form.priority].hint || 'Normal: ganz normale Benachrichtigung'}>
            <div className="chip-row">
              {Object.entries(PRIORITY).map(([v, p]) => (
                <button type="button" key={v} className={`chip prio-${v}` + (form.priority === v ? ' active' : '')}
                  onClick={() => setForm((f) => ({ ...f, priority: v }))}>{p.label}</button>
              ))}
            </div>
          </Field>
        )}
        <Field label="Datum">
          <input type="date" value={form.date} onChange={set('date')} required />
        </Field>
        <div className="form-row">
          <Field label="Beginn" hint="Leer = ganztägig">
            <input type="time" value={form.start} onChange={set('start')} />
          </Field>
          <Field label="Ende">
            <input type="time" value={form.end} onChange={set('end')} disabled={!form.start} />
          </Field>
        </div>
        <Field label="Ort">
          <input value={form.location} onChange={set('location')} placeholder="Optional" />
        </Field>
        <Field label="Infos">
          <textarea value={form.description} onChange={set('description')} rows={3} placeholder="Optional: Ablauf, Get-in, Gage, …" />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Speichert…' : 'Speichern'}</button>
        </div>
      </form>
    </Modal>
  )
}
