import { useState } from 'react'
import { supabase, save } from '../lib/supabase'
import { PROJECT_STATUS } from '../lib/projects'
import { TOPIC_COLORS } from '../lib/topics'
import { Field, Modal } from './ui'

export default function ProjectForm({ project, onClose, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    name: project?.name ?? '',
    description: project?.description ?? '',
    color: project?.color ?? 'bordeaux',
    due_date: project?.due_date ?? '',
    status: project?.status ?? 'active',
  })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    const payload = { ...form, name: form.name.trim(), due_date: form.due_date || null }
    const query = project
      ? supabase.from('projects').update(payload).eq('id', project.id)
      : supabase.from('projects').insert(payload)
    const res = await save(query.select().single())
    setBusy(false)
    if (res) {
      onSaved?.(res)
      onClose()
    }
  }

  return (
    <Modal title={project ? 'Projekt bearbeiten' : 'Neues Projekt'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Name">
          <input value={form.name} onChange={set('name')} required autoFocus={!project} placeholder="z.B. Session mit Moritz, Album, Tour 2027" />
        </Field>
        <Field label="Worum geht's?" hint="Optional. Ziel, Ansprechpartner, wichtige Infos">
          <textarea value={form.description} onChange={set('description')} rows={4} />
        </Field>
        <div className="form-row">
          <Field label="Fertig bis">
            <input type="date" value={form.due_date} onChange={set('due_date')} />
          </Field>
          <Field label="Farbe">
            <select value={form.color} onChange={set('color')} className={'topic-color topic-' + form.color}>
              {Object.entries(TOPIC_COLORS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        </div>
        {project && (
          <Field label="Status">
            <select value={form.status} onChange={set('status')}>
              {Object.entries(PROJECT_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
