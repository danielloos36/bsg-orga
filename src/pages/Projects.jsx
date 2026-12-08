import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { dueInfo } from '../lib/format'
import { progressOf } from '../lib/projects'
import ProjectForm from '../components/ProjectForm'
import { Avatar, Empty, ErrorBox, Loading, PageHeader, Segmented } from '../components/ui'
import { Plus } from '../components/Icons'

export default function Projects() {
  const { memberName } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? 'active'
  const [creating, setCreating] = useState(false)

  const { data: projects, error } = useQuery(async () =>
    unwrap(await supabase.from('projects').select('*, tasks(id, status, assignee_id)')))

  const list = (projects ?? [])
    .filter((p) => status === 'all' || p.status === status)
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.name.localeCompare(b.name, 'de'))

  return (
    <div className="stack">
      <PageHeader title="Projekte" subtitle="Größere Vorhaben mit ihren Aufgaben"
        action={<button className="btn btn-primary" onClick={() => setCreating(true)}><Plus width={18} height={18} /> Neu</button>} />

      <div className="filters">
        <Segmented value={status} onChange={(v) => setParams({ status: v }, { replace: true })}
          options={[['active', 'Laufend'], ['done', 'Abgeschlossen'], ['all', 'Alle']]} />
      </div>

      {error && <ErrorBox error={error} />}
      {!projects && !error && <Loading />}
      {projects && (list.length === 0
        ? <Empty>{status === 'active' ? 'Noch keine laufenden Projekte. Leg eins an, z.B. „Session mit Moritz“.' : 'Hier ist noch nichts.'}</Empty>
        : (
          <div className="project-grid">
            {list.map((p) => {
              const prog = progressOf(p.tasks)
              const due = p.due_date && p.status === 'active' ? dueInfo(p.due_date) : null
              const people = [...new Set(p.tasks.filter((t) => t.status !== 'done' && t.assignee_id).map((t) => t.assignee_id))]
              return (
                <Link key={p.id} to={`/projekte/${p.id}`} className={`card project-card topic-${p.color}` + (p.status === 'done' ? ' is-done' : '')}>
                  <div className="project-card-head">
                    <h2>{p.name}</h2>
                    {p.status === 'done' && <span className="badge badge-muted">Abgeschlossen</span>}
                  </div>
                  <div className="project-progress">
                    <div className="progress"><span style={{ width: prog.pct + '%' }} /></div>
                    <span className="muted small">{prog.total ? `${prog.done}/${prog.total} erledigt` : 'noch keine Aufgaben'}</span>
                  </div>
                  <div className="item-meta">
                    {due && <span className={'due ' + due.tone}>{due.label}</span>}
                    {prog.open > 0 && <span className="muted">{prog.open} offen</span>}
                    {people.length > 0 && (
                      <span className="avatar-stack" title={people.map(memberName).join(', ')}>
                        {people.slice(0, 5).map((u) => <Avatar key={u} id={u} name={memberName(u)} size={22} />)}
                      </span>
                    )}
                  </div>
                </Link>
              )
            })}
          </div>
        ))}

      {creating && <ProjectForm onClose={() => setCreating(false)} onSaved={(p) => navigate(`/projekte/${p.id}`)} />}
    </div>
  )
}
