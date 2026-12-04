import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { startOfToday, todayKey } from '../lib/format'
import TaskItem from '../components/TaskItem'
import TaskForm from '../components/TaskForm'
import EventItem from '../components/EventItem'
import { Empty, ErrorBox, Loading } from '../components/ui'
import { Plus } from '../components/Icons'

const byDue = (a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')

export default function Dashboard() {
  const { userId, me } = useAuth()
  const [creating, setCreating] = useState(false)

  const { data, error, reload, setData } = useQuery(async () => {
    const [mine, delegated, events] = await Promise.all([
      supabase.from('tasks').select('*, task_comments(count)').eq('assignee_id', userId).neq('status', 'done'),
      supabase.from('tasks').select('*, task_comments(count)').eq('created_by', userId).neq('assignee_id', userId).neq('status', 'done'),
      supabase.from('events').select('*, event_responses(user_id, status)')
        .gte('starts_at', startOfToday().toISOString()).order('starts_at').limit(4),
    ])
    return { mine: unwrap(mine).sort(byDue), delegated: unwrap(delegated).sort(byDue), events: unwrap(events) }
  }, [userId])

  const updateTask = (list) => (t) =>
    setData((d) => ({ ...d, [list]: d[list].map((x) => (x.id === t.id ? t : x)) }))

  const hour = new Date().getHours()
  const greeting = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hi' : 'Guten Abend'
  const overdue = data?.mine.filter((t) => t.due_date && t.due_date < todayKey()).length ?? 0
  const openCount = data?.mine.filter((t) => t.status !== 'done').length ?? 0
  const missingRsvp = data?.events.filter((e) => e.type !== 'deadline' && !e.event_responses.some((r) => r.user_id === userId)).length ?? 0

  return (
    <div className="stack">
      <div className="hero">
        <h1>{greeting}{me ? `, ${me.name.split(' ')[0]}` : ''}!</h1>
        <p className="muted">Dein Bereich: alles, was gerade bei dir liegt.</p>
      </div>

      {error && <ErrorBox error={error} />}
      {!data && !error && <Loading />}

      {data && (
        <>
          <div className="stats">
            <Link to="/aufgaben" className="stat"><strong>{openCount}</strong><span>offene Aufgaben</span></Link>
            <Link to="/aufgaben" className={'stat' + (overdue ? ' stat-danger' : '')}><strong>{overdue}</strong><span>überfällig</span></Link>
            <Link to="/termine" className={'stat' + (missingRsvp ? ' stat-warn' : '')}><strong>{missingRsvp}</strong><span>Termine ohne Antwort</span></Link>
          </div>

          <section>
            <div className="section-head">
              <h2 className="section-title">Meine Aufgaben</h2>
              <button className="btn btn-small" onClick={() => setCreating(true)}><Plus width={16} height={16} /> Aufgabe</button>
            </div>
            <div className="list">
              {data.mine.length === 0
                ? <Empty>Nichts zu tun – entspann dich oder üb ein bisschen. 🎸</Empty>
                : data.mine.map((t) => <TaskItem key={t.id} task={t} showAssignee={false} onChange={updateTask('mine')} />)}
            </div>
          </section>

          <section>
            <div className="section-head">
              <h2 className="section-title">Nächste Termine</h2>
              <Link to="/termine" className="link-btn">Alle</Link>
            </div>
            <div className="list">
              {data.events.length === 0
                ? <Empty>Keine anstehenden Termine.</Empty>
                : data.events.map((e) => <EventItem key={e.id} event={e} />)}
            </div>
          </section>

          {data.delegated.length > 0 && (
            <section>
              <div className="section-head">
                <h2 className="section-title">Von mir verteilt</h2>
              </div>
              <div className="list">
                {data.delegated.map((t) => <TaskItem key={t.id} task={t} onChange={updateTask('delegated')} />)}
              </div>
            </section>
          )}
        </>
      )}

      {creating && <TaskForm defaultAssignee={userId} onClose={() => setCreating(false)} onSaved={reload} />}
    </div>
  )
}
