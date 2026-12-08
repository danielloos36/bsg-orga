import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase, save } from '../lib/supabase'
import { dueInfo } from '../lib/format'
import { Avatar } from './ui'
import { TopicBadge } from './Topics'
import { Check, Comment, Project } from './Icons'

/** Erledigt-Haken umschalten. Gibt den neuen Status zurück oder null bei Fehler. */
export async function toggleDone(task) {
  const status = task.status === 'done' ? 'open' : 'done'
  const ok = await save(supabase.from('tasks').update({ status }).eq('id', task.id))
  return ok ? status : null
}

export default function TaskItem({ task, onChange, showAssignee = true, topics, projects }) {
  const project = projects && task.project_id ? projects[task.project_id] : null
  const { memberName } = useAuth()
  const done = task.status === 'done'
  const comments = task.task_comments?.[0]?.count ?? 0
  const due = task.due_date && !done ? dueInfo(task.due_date) : null

  async function toggle() {
    const status = await toggleDone(task)
    if (status) onChange?.({ ...task, status })
  }

  return (
    <div className={'item task-item' + (done ? ' is-done' : '')}>
      <button className={'check' + (done ? ' checked' : '')} onClick={toggle}
        aria-label={done ? 'Als offen markieren' : 'Als erledigt markieren'}>
        <Check width={16} height={16} strokeWidth={3} />
      </button>
      <Link to={`/aufgaben/${task.id}`} className="item-body">
        {project && <div className={`task-project topic-${project.color}`}><Project width={12} height={12} /> {project.name}</div>}
        <div className="item-title">{task.title}</div>
        <div className="item-meta">
          {task.status === 'in_progress' && <span className="badge badge-progress">In Arbeit</span>}
          {due && <span className={'due ' + due.tone}>{due.label}</span>}
          {showAssignee && (
            <span className="meta-person">
              <Avatar id={task.assignee_id} name={memberName(task.assignee_id)} size={18} />
              {task.assignee_id ? memberName(task.assignee_id) : 'Nicht zugeteilt'}
            </span>
          )}
          {topics && (task.task_topics ?? []).map((x) => <TopicBadge key={x.topic_id} topic={topics[x.topic_id]} />)}
          {comments > 0 && <span className="meta-icon"><Comment width={14} height={14} /> {comments}</span>}
        </div>
      </Link>
    </div>
  )
}
