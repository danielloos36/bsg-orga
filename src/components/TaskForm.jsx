import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase, save, unwrap } from '../lib/supabase'
import { useQuery } from '../lib/hooks'
import { TASK_STATUS, fmtDate } from '../lib/format'
import { saveTaskTopics, topicIdsOf, useTopics } from '../lib/topics'
import { useProjects } from '../lib/projects'
import { Field, Modal } from './ui'
import { TopicPicker } from './Topics'

/** defaults: Vorbelegung für neue Aufgaben, z.B. { event_id, title, description, assignee_id, topic_ids } */
export default function TaskForm({ task, defaultAssignee = '', defaults = {}, onClose, onSaved }) {
  const { members, userId } = useAuth()
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    title: task?.title ?? defaults.title ?? '',
    description: task?.description ?? defaults.description ?? '',
    assignee_id: task?.assignee_id ?? defaults.assignee_id ?? defaultAssignee,
    event_id: task?.event_id ?? defaults.event_id ?? '',
    project_id: task?.project_id ?? defaults.project_id ?? '',
    due_date: task?.due_date ?? '',
    status: task?.status ?? 'open',
  })
  const initialTopics = task ? topicIdsOf(task) : defaults.topic_ids ?? []
  const [topicIds, setTopicIds] = useState(initialTopics)
  const [autoHint, setAutoHint] = useState(null)
  const { data: topics, error: topicsError, reload: reloadTopics } = useTopics()
  const { data: projects, error: projectsError } = useProjects()
  // Abgeschlossene Projekte nur anbieten, wenn die Aufgabe schon dazugehört
  const projectOptions = (projects ?? []).filter((p) => p.status === 'active' || p.id === form.project_id)
  const { data: events } = useQuery(async () =>
    unwrap(await supabase.from('events').select('id, title, starts_at')
      .gte('starts_at', new Date(Date.now() - 30 * 86400000).toISOString()).order('starts_at')))
  // Der aktuell zugeordnete Termin soll auch dann wählbar bleiben, wenn er älter ist
  const eventOptions = events && form.event_id && !events.some((e) => e.id === form.event_id)
    ? [{ id: form.event_id, title: 'Bisheriger Termin', starts_at: null }, ...events]
    : events ?? []
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  // Thema mit fester zuständiger Person gewählt und noch niemand zuständig → Person eintragen
  function changeTopics(ids, clicked) {
    setTopicIds(ids)
    const added = ids.includes(clicked.id)
    if (added && clicked.default_assignee_id && !form.assignee_id) {
      setForm((f) => ({ ...f, assignee_id: clicked.default_assignee_id }))
      setAutoHint(`Zuständig automatisch über „${clicked.name}“`)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    const payload = {
      ...form,
      title: form.title.trim(),
      assignee_id: form.assignee_id || null,
      due_date: form.due_date || null,
      event_id: form.event_id || null,
      project_id: form.project_id || null,
    }
    if (projectsError) delete payload.project_id // vor Update 5
    const query = task
      ? supabase.from('tasks').update(payload).eq('id', task.id)
      : supabase.from('tasks').insert(payload)
    const res = await save(query.select().single())
    if (res) {
      try {
        await saveTaskTopics(res.id, task ? initialTopics : [], topicIds)
      } catch (err) {
        alert('Die Themen konnten nicht gespeichert werden:\n' + err.message)
      }
    }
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
          <input value={form.title} onChange={set('title')} required autoFocus={!task} placeholder="z.B. Proberaum für Samstag buchen" />
        </Field>
        <Field label="Details">
          <textarea value={form.description} onChange={set('description')} rows={4} placeholder="Optional" />
        </Field>
        <div className="form-row">
          <Field label="Zuständig" hint={autoHint}>
            <select value={form.assignee_id} onChange={(e) => { setAutoHint(null); set('assignee_id')(e) }}>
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
        {!projectsError && projects && (projectOptions.length > 0 || form.project_id) && (
          <Field label="Projekt" hint="Optional. Die Aufgabe erscheint dann auch im Projekt">
            <select value={form.project_id} onChange={set('project_id')}>
              <option value="">Kein Projekt</option>
              {projectOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        {!topicsError && (
          <div className="field">
            <span className="field-label">Themen</span>
            {topics ? <TopicPicker topics={topics} value={topicIds} onChange={changeTopics} onCreated={reloadTopics} /> : <span className="muted small">Lädt…</span>}
            <span className="field-hint">Optional, mehrere möglich. Verwalten unter Aufgaben → Themen</span>
          </div>
        )}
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
