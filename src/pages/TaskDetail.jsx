import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { TASK_STATUS, dueInfo, fmtDate } from '../lib/format'
import TaskForm from '../components/TaskForm'
import { ErrorBox, Linkify, Loading, Segmented } from '../components/ui'
import Attachments from '../components/Attachments'
import CommentThread from '../components/CommentThread'
import { removeFilesOf } from '../lib/attachments'
import { Back, Calendar, Edit, Trash } from '../components/Icons'

export default function TaskDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { userId, members, memberName } = useAuth()
  const [editing, setEditing] = useState(false)

  const { data: task, error, reload, setData } = useQuery(async () =>
    unwrap(await supabase.from('tasks').select('*, task_comments(*), events(id, title, starts_at)').eq('id', id).maybeSingle()) ?? false, [id])

  if (error) return <ErrorBox error={error} />
  if (task === null) return <Loading />
  if (!task) return <div className="empty">Diese Aufgabe gibt es nicht (mehr). <Link to="/aufgaben">Zur Übersicht</Link></div>

  const comments = task.task_comments

  async function patch(changes) {
    setData((t) => ({ ...t, ...changes }))
    if (!(await save(supabase.from('tasks').update(changes).eq('id', id)))) reload()
  }

  async function remove() {
    if (!confirm(`„${task.title}“ wirklich löschen?`)) return
    await removeFilesOf('task', id)
    if (await save(supabase.from('tasks').delete().eq('id', id))) navigate('/aufgaben')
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
          {task.events && (
            <>
              <dt>Termin</dt>
              <dd><Link to={`/termine/${task.events.id}`} className="inline-icon"><Calendar width={16} height={16} /> {task.events.title} · {fmtDate(task.events.starts_at)}</Link></dd>
            </>
          )}
          <dt>Erstellt</dt>
          <dd className="muted">von {memberName(task.created_by)} · {fmtDate(task.created_at)}</dd>
        </dl>

        {task.description && <div className="description"><Linkify text={task.description} /></div>}
      </section>

      <Attachments kind="task" parentId={id} />

      <section>
        <h2 className="section-title">Kommentare {comments.length > 0 && <span className="muted">({comments.length})</span>}</h2>
        <CommentThread table="task_comments" column="task_id" parentId={id} comments={comments} reload={reload}
          placeholder="Kommentar schreiben… (@ für Erwähnung)" />
      </section>

      {editing && <TaskForm task={task} onClose={() => setEditing(false)} onSaved={reload} />}
    </div>
  )
}
