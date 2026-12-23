import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useQuery } from '../lib/hooks'
import { dueInfo, fmtDate } from '../lib/format'
import { PROJECT_STATUS, progressOf } from '../lib/projects'
import { useTopics } from '../lib/topics'
import ProjectForm from '../components/ProjectForm'
import TaskForm from '../components/TaskForm'
import TaskItem from '../components/TaskItem'
import RichText, { toggleChecklistLine } from '../components/RichText'
import { ErrorBox, Loading, Segmented } from '../components/ui'
import { Back, Edit, Plus, Trash } from '../components/Icons'

const STATUS_ORDER = { in_progress: 0, open: 1, done: 2 }
const sortTasks = (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
  || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.created_at.localeCompare(b.created_at)

export default function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const { data: topics } = useTopics()
  const topicMap = Object.fromEntries((topics ?? []).map((t) => [t.id, t]))

  const { data: project, error, reload, setData } = useQuery(async () =>
    unwrap(await supabase.from('projects').select('*, tasks(*, task_comments(count), task_topics(topic_id))').eq('id', id).maybeSingle()) ?? false, [id])

  if (error) return <ErrorBox error={error} />
  if (project === null) return <Loading />
  if (!project) return <div className="empty">Dieses Projekt gibt es nicht (mehr). <Link to="/projekte">Zur Übersicht</Link></div>

  const tasks = [...project.tasks].sort(sortTasks)
  const open = tasks.filter((t) => t.status !== 'done')
  const done = tasks.filter((t) => t.status === 'done')
  const prog = progressOf(tasks)
  const due = project.due_date && project.status === 'active' ? dueInfo(project.due_date) : null

  async function setStatus(status) {
    setData((p) => ({ ...p, status }))
    if (!(await save(supabase.from('projects').update({ status }).eq('id', id)))) reload()
  }

  /** Checklisten-Punkt in der Beschreibung abhaken */
  async function toggleDescription(line) {
    const description = toggleChecklistLine(project.description, line)
    setData((p) => ({ ...p, description }))
    if (!(await save(supabase.from('projects').update({ description }).eq('id', id)))) reload()
  }

  async function remove() {
    const msg = tasks.length
      ? `„${project.name}“ löschen? Die ${tasks.length} Aufgaben bleiben erhalten, sie gehören dann nur zu keinem Projekt mehr.`
      : `„${project.name}“ löschen?`
    if (!confirm(msg)) return
    if (await save(supabase.from('projects').delete().eq('id', id))) navigate('/projekte')
  }

  const updateTask = (t) => setData((p) => ({ ...p, tasks: p.tasks.map((x) => (x.id === t.id ? t : x)) }))

  return (
    <div className="stack">
      <div className="detail-nav">
        <Link to="/projekte" className="back-link"><Back width={18} height={18} /> Projekte</Link>
        <div className="detail-actions">
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Bearbeiten"><Edit /></button>
          <button className="icon-btn danger" onClick={remove} aria-label="Löschen"><Trash /></button>
        </div>
      </div>

      <section className={`card project-head topic-${project.color}`}>
        <h1 className={'detail-title' + (project.status === 'done' ? ' is-done' : '')}>{project.name}</h1>
        <Segmented value={project.status} onChange={setStatus} options={Object.entries(PROJECT_STATUS)} />
        <div className="project-progress">
          <div className="progress"><span style={{ width: prog.pct + '%' }} /></div>
          <span className="muted small">{prog.total ? `${prog.done} von ${prog.total} Aufgaben erledigt` : 'Noch keine Aufgaben'}</span>
        </div>
        {project.due_date && (
          <p className="small">Fertig bis: <span className={'due ' + (due?.tone ?? '')}>{fmtDate(project.due_date)}{due?.tone === 'danger' ? ' · überfällig' : ''}</span></p>
        )}
        {project.description && (
          <div className="description">
            <RichText text={project.description} onToggle={toggleDescription} />
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h2 className="section-title">Aufgaben {open.length > 0 && <span className="muted">({open.length} offen)</span>}</h2>
          <button className="btn btn-small" onClick={() => setAdding(true)}><Plus width={16} height={16} /> Aufgabe</button>
        </div>
        {tasks.length === 0 && <p className="muted small">Noch keine Aufgaben. Leg die nächsten Schritte an, z.B. „Studio anfragen“ oder „Demos rumschicken“.</p>}
        {open.length > 0 && <div className="list">{open.map((t) => <TaskItem key={t.id} task={t} topics={topicMap} onChange={updateTask} />)}</div>}
        {done.length > 0 && (
          <>
            <button className="link-btn mt" onClick={() => setShowDone((s) => !s)}>
              {showDone ? 'Erledigte ausblenden' : `${done.length} erledigte anzeigen`}
            </button>
            {showDone && <div className="list mt">{done.map((t) => <TaskItem key={t.id} task={t} topics={topicMap} onChange={updateTask} />)}</div>}
          </>
        )}
      </section>

      {editing && <ProjectForm project={project} onClose={() => setEditing(false)} onSaved={reload} />}
      {adding && <TaskForm defaults={{ project_id: id }} onClose={() => setAdding(false)} onSaved={reload} />}
    </div>
  )
}
