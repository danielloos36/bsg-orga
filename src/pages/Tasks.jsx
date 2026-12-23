import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import TaskItem from '../components/TaskItem'
import TaskForm from '../components/TaskForm'
import { TopicManager } from '../components/Topics'
import { topicIdsOf, useTopics } from '../lib/topics'
import { useProjects } from '../lib/projects'
import { Empty, ErrorBox, Loading, PageHeader, Segmented } from '../components/ui'
import { Plus } from '../components/Icons'

const STATUS_ORDER = { in_progress: 0, open: 1, done: 2 }

function sortTasks(a, b) {
  if (STATUS_ORDER[a.status] !== STATUS_ORDER[b.status]) return STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
  if (a.status === 'done') return b.updated_at.localeCompare(a.updated_at)
  return (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || b.created_at.localeCompare(a.created_at)
}

export default function Tasks() {
  const { userId, members } = useAuth()
  const [params, setParams] = useSearchParams()
  const person = params.get('person') ?? 'all'
  const status = params.get('status') ?? 'active'
  const topic = params.get('thema') ?? 'all'
  const project = params.get('projekt') ?? 'all'
  const setFilter = (k, v) => setParams((p) => { p.set(k, v); return p }, { replace: true })
  const [creating, setCreating] = useState(false)
  const [managing, setManaging] = useState(false)
  const { data: topics, reload: reloadTopics } = useTopics()
  const topicMap = Object.fromEntries((topics ?? []).map((t) => [t.id, t]))
  const { data: projects } = useProjects()
  const projectMap = Object.fromEntries((projects ?? []).map((p) => [p.id, p]))

  const { data: tasks, error, reload, setData } = useQuery(async () => {
    let res = await supabase.from('tasks').select('*, task_comments(count), task_topics(topic_id)')
    // Falls Update 5 (Themen) noch nicht eingespielt ist
    if (res.error) res = await supabase.from('tasks').select('*, task_comments(count)')
    return unwrap(res)
  })

  const filtered = (tasks ?? [])
    .filter((t) => {
      if (person === 'me') return t.assignee_id === userId
      if (person === 'none') return !t.assignee_id
      if (person !== 'all') return t.assignee_id === person
      return true
    })
    .filter((t) => (project === 'all' ? true : project === 'none' ? !t.project_id : t.project_id === project))
    .filter((t) => {
      if (topic === 'all') return true
      const ids = topicIdsOf(t)
      return topic === 'none' ? ids.length === 0 : ids.includes(topic)
    })
    .filter((t) => (status === 'active' ? t.status !== 'done' : status === 'done' ? t.status === 'done' : true))
    .sort(sortTasks)

  const update = (t) => setData((list) => list.map((x) => (x.id === t.id ? t : x)))

  return (
    <div className="stack">
      <PageHeader
        title="Aufgaben"
        action={<button className="btn btn-primary" onClick={() => setCreating(true)}><Plus width={18} height={18} /> Neu</button>}
      />

      <div className="filters">
        <Segmented value={status} onChange={(v) => setFilter('status', v)}
          options={[['active', 'Offen'], ['done', 'Erledigt'], ['all', 'Alle']]} />
        <div className="filter-selects">
        <select value={person} onChange={(e) => setFilter('person', e.target.value)} aria-label="Person filtern">
          <option value="all">Alle Personen</option>
          <option value="me">Nur meine</option>
          <option value="none">Nicht zugeteilt</option>
          {members.filter((m) => m.id !== userId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        {projects && projects.length > 0 && (
          <select value={project} onChange={(e) => setFilter('projekt', e.target.value)} aria-label="Projekt filtern">
            <option value="all">Alle Projekte</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status === 'done' ? ' (abgeschlossen)' : ''}</option>)}
            <option value="none">Ohne Projekt</option>
          </select>
        )}
        {topics && (
          <>
            <select value={topic} onChange={(e) => setFilter('thema', e.target.value)} aria-label="Thema filtern">
              <option value="all">Alle Themen</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              <option value="none">Ohne Thema</option>
            </select>
          </>
        )}
        {topics && <button className="btn btn-small btn-ghost filter-manage" onClick={() => setManaging(true)}>Themen verwalten</button>}
        </div>
      </div>

      {error && <ErrorBox error={error} />}
      {!tasks && !error && <Loading />}
      {tasks && (
        <div className="list">
          {filtered.length === 0
            ? <Empty>{person !== 'all' || topic !== 'all' || project !== 'all'
              ? 'Keine Aufgaben für diese Auswahl.'
              : status === 'done' ? 'Noch nichts erledigt.' : status === 'all' ? 'Noch keine Aufgaben.' : 'Keine offenen Aufgaben. Stark!'}</Empty>
            : filtered.map((t) => <TaskItem key={t.id} task={t} topics={topicMap} projects={projectMap} onChange={update} />)}
        </div>
      )}

      {managing && (
        <TopicManager topics={topics} onClose={() => setManaging(false)} onChanged={() => { reloadTopics(); reload() }} />
      )}

      {creating && (
        <TaskForm defaults={{
          ...(topic !== 'all' && topic !== 'none' ? { topic_ids: [topic] } : {}),
          ...(project !== 'all' && project !== 'none' ? { project_id: project } : {}),
        }} defaultAssignee={person !== 'all' && person !== 'none' ? (person === 'me' ? userId : person) : ''}
          onClose={() => setCreating(false)} onSaved={reload} />
      )}
    </div>
  )
}
