import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { TASK_STATUS, dueInfo, fmtAgo, fmtDate } from '../lib/format'
import TaskForm from '../components/TaskForm'
import { Avatar, ErrorBox, Linkify, Loading, Segmented } from '../components/ui'
import { Back, Edit, Trash } from '../components/Icons'

export default function TaskDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { userId, members, memberName } = useAuth()
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState('')
  const [sending, setSending] = useState(false)

  const { data: task, error, reload, setData } = useQuery(async () =>
    unwrap(await supabase.from('tasks').select('*, task_comments(*)').eq('id', id).maybeSingle()) ?? false, [id])

  if (error) return <ErrorBox error={error} />
  if (task === null) return <Loading />
  if (!task) return <div className="empty">Diese Aufgabe gibt es nicht (mehr). <Link to="/aufgaben">Zur Übersicht</Link></div>

  const comments = [...task.task_comments].sort((a, b) => a.created_at.localeCompare(b.created_at))

  async function patch(changes) {
    setData((t) => ({ ...t, ...changes }))
    if (!(await save(supabase.from('tasks').update(changes).eq('id', id)))) reload()
  }

  async function remove() {
    if (!confirm(`„${task.title}“ wirklich löschen?`)) return
    if (await save(supabase.from('tasks').delete().eq('id', id))) navigate('/aufgaben')
  }

  async function sendComment(e) {
    e.preventDefault()
    if (!comment.trim()) return
    setSending(true)
    const ok = await save(supabase.from('task_comments').insert({ task_id: id, body: comment.trim() }))
    setSending(false)
    if (ok) {
      setComment('')
      reload()
    }
  }

  async function deleteComment(c) {
    if (!confirm('Kommentar löschen?')) return
    if (await save(supabase.from('task_comments').delete().eq('id', c.id))) reload()
  }

  const due = task.due_date && task.status !== 'done' ? dueInfo(task.due_date) : null

  return (
    <div className="stack">
      <div className="detail-nav">
        <Link to="/aufgaben" className="back-link"><Back width={18} height={18} /> Aufgaben</Link>
        <div className="detail-actions">
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Bearbeiten"><Edit /></button>
          <button className="icon-btn danger" onClick={remove} aria-label="Löschen"><Trash /></button>
        </div>
      </div>

      <section className="card">
        <h1 className={'detail-title' + (task.status === 'done' ? ' is-done' : '')}>{task.title}</h1>
        <Segmented value={task.status} onChange={(status) => patch({ status })} options={Object.entries(TASK_STATUS)} />

        <dl className="props">
          <dt>Zuständig</dt>
          <dd>
            <select value={task.assignee_id ?? ''} onChange={(e) => patch({ assignee_id: e.target.value || null })}>
              <option value="">Nicht zugeteilt</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === userId ? ' (ich)' : ''}</option>)}
            </select>
          </dd>
          <dt>Fällig</dt>
          <dd>
            {task.due_date
              ? <span className={'due ' + (due?.tone ?? '')}>{due ? due.label : fmtDate(task.due_date)}</span>
              : <span className="muted">kein Datum</span>}
          </dd>
          <dt>Erstellt</dt>
          <dd className="muted">von {memberName(task.created_by)} · {fmtDate(task.created_at)}</dd>
        </dl>

        {task.description && <div className="description"><Linkify text={task.description} /></div>}
      </section>

      <section>
        <h2 className="section-title">Kommentare {comments.length > 0 && <span className="muted">({comments.length})</span>}</h2>
        <div className="comments">
          {comments.map((c) => (
            <div key={c.id} className="comment">
              <Avatar id={c.author_id} name={memberName(c.author_id)} size={30} />
              <div className="comment-body">
                <div className="comment-head">
                  <strong>{memberName(c.author_id)}</strong>
                  <span className="muted small">{fmtAgo(c.created_at)}</span>
                  {c.author_id === userId && (
                    <button className="icon-btn tiny" onClick={() => deleteComment(c)} aria-label="Kommentar löschen"><Trash width={14} height={14} /></button>
                  )}
                </div>
                <Linkify text={c.body} />
              </div>
            </div>
          ))}
        </div>
        <form onSubmit={sendComment} className="comment-form">
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder="Kommentar schreiben…"
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) sendComment(e) }} />
          <button className="btn btn-primary" disabled={sending || !comment.trim()}>Senden</button>
        </form>
      </section>

      {editing && <TaskForm task={task} onClose={() => setEditing(false)} onSaved={reload} />}
    </div>
  )
}
