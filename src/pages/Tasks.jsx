import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import TaskItem from '../components/TaskItem'
import TaskForm from '../components/TaskForm'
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
  const setFilter = (k, v) => setParams((p) => { p.set(k, v); return p }, { replace: true })
  const [creating, setCreating] = useState(false)

  const { data: tasks, error, reload, setData } = useQuery(async () =>
    unwrap(await supabase.from('tasks').select('*, task_comments(count)')))

  const filtered = (tasks ?? [])
    .filter((t) => {
      if (person === 'me') return t.assignee_id === userId
      if (person === 'none') return !t.assignee_id
      if (person !== 'all') return t.assignee_id === person
      return true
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
        <select value={person} onChange={(e) => setFilter('person', e.target.value)} aria-label="Person filtern">
          <option value="all">Alle Personen</option>
          <option value="me">Nur meine</option>
          <option value="none">Nicht zugeteilt</option>
          {members.filter((m) => m.id !== userId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>

      {error && <ErrorBox error={error} />}
      {!tasks && !error && <Loading />}
      {tasks && (
        <div className="list">
          {filtered.length === 0
            ? <Empty>{status === 'done' ? 'Noch nichts erledigt.' : 'Keine offenen Aufgaben. Stark!'}</Empty>
            : filtered.map((t) => <TaskItem key={t.id} task={t} onChange={update} />)}
        </div>
      )}

      {creating && (
        <TaskForm defaultAssignee={person !== 'all' && person !== 'none' ? (person === 'me' ? userId : person) : ''}
          onClose={() => setCreating(false)} onSaved={reload} />
      )}
    </div>
  )
}
