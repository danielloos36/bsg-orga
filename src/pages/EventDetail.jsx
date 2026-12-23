import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { EVENT_TYPES, PRIORITY, RSVP, eventTime, fmtDate } from '../lib/format'
import EventForm from '../components/EventForm'
import TaskForm from '../components/TaskForm'
import TaskItem from '../components/TaskItem'
import Attachments from '../components/Attachments'
import CommentThread from '../components/CommentThread'
import RichText, { findMentions, toggleChecklistLine } from '../components/RichText'
import NudgeButton from '../components/NudgeButton'
import { removeFilesOf } from '../lib/attachments'
import { Avatar, ErrorBox, Loading } from '../components/ui'
import { Back, Clock, Edit, MapPin, Music, Plus, Trash } from '../components/Icons'

export default function EventDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { userId, members, memberName } = useAuth()
  const [editing, setEditing] = useState(false)
  const [taskDraft, setTaskDraft] = useState(null) // Vorbelegung für neue Aufgabe oder null

  const { data: event, error, reload, setData } = useQuery(async () => {
    const [ev, tasks] = await Promise.all([
      supabase.from('events')
        .select('*, event_responses(user_id, status), setlists(id, name), event_comments(*)')
        .eq('id', id).maybeSingle(),
      supabase.from('tasks').select('*, task_comments(count)').eq('event_id', id).order('created_at'),
    ])
    const data = unwrap(ev)
    return data ? { ...data, tasks: unwrap(tasks) } : false
  }, [id])

  if (error) return <ErrorBox error={error} />
  if (event === null) return <Loading />
  if (!event) return <div className="empty">Diesen Termin gibt es nicht (mehr). <Link to="/termine">Zur Übersicht</Link></div>

  const responses = event.event_responses
  const mine = responses.find((r) => r.user_id === userId)?.status
  const prio = event.priority && event.priority !== 'normal' && event.type !== 'deadline' && new Date(event.starts_at) > new Date() ? event.priority : null

  async function respond(status) {
    const others = responses.filter((r) => r.user_id !== userId)
    if (status === mine) {
      setData((e) => ({ ...e, event_responses: others }))
      await save(supabase.from('event_responses').delete().eq('event_id', id).eq('user_id', userId))
    } else {
      setData((e) => ({ ...e, event_responses: [...others, { user_id: userId, status }] }))
      await save(supabase.from('event_responses').upsert({ event_id: id, user_id: userId, status }))
    }
    reload()
  }

  /** Checklisten-Punkt in den Infos abhaken */
  async function toggleDescription(line) {
    const description = toggleChecklistLine(event.description, line)
    setData((e) => ({ ...e, description }))
    if (!(await save(supabase.from('events').update({ description }).eq('id', id)))) reload()
  }

  async function remove() {
    if (!confirm(`„${event.title}“ wirklich löschen?`)) return
    await removeFilesOf('event', id)
    if (await save(supabase.from('events').delete().eq('id', id))) navigate('/termine')
  }

  async function createSetlist() {
    const res = await save(supabase.from('setlists').insert({ name: `Setlist ${event.title}`, event_id: id }).select().single())
    if (res) navigate(`/setlists/${res.id}`)
  }

  /** Aus einem Kommentar eine Aufgabe machen: erste Zeile als Titel, erste Erwähnung als zuständig */
  function taskFromComment(c) {
    const first = c.body.split('\n').find((l) => l.trim()) ?? ''
    const title = first.replace(/^\s*[-*] (\[[ xX]\] )?/, '').replace(/@\S+\s?/g, '').trim().slice(0, 120)
    setTaskDraft({ event_id: id, title, description: c.body, assignee_id: findMentions(c.body, members)[0] ?? '' })
  }

  const openTasks = event.tasks.filter((t) => t.status !== 'done').length
  const updateTask = (t) => setData((e) => ({ ...e, tasks: e.tasks.map((x) => (x.id === t.id ? t : x)) }))

  return (
    <div className="stack">
      <div className="detail-nav">
        <Link to="/termine" className="back-link"><Back width={18} height={18} /> Termine</Link>
        <div className="detail-actions">
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Bearbeiten"><Edit /></button>
          <button className="icon-btn danger" onClick={remove} aria-label="Löschen"><Trash /></button>
        </div>
      </div>

      <section className="card">
        <span className={`badge type-${event.type}`}>{EVENT_TYPES[event.type]}</span>
        {prio && <span className={`badge prio-${prio} badge-gap`}>{PRIORITY[prio].short}</span>}
        <h1 className="detail-title">{event.title}</h1>
        <div className="event-facts">
          <div><Clock width={18} height={18} /> {fmtDate(event.starts_at)} · {eventTime(event)}</div>
          {event.location && (
            <div>
              <MapPin width={18} height={18} />
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`} target="_blank" rel="noreferrer">
                {event.location}
              </a>
            </div>
          )}
        </div>
        {event.description && (
          <div className="description">
            <RichText text={event.description} onToggle={toggleDescription} />
          </div>
        )}
      </section>

      {event.type !== 'deadline' && (
        <section className="card">
          <h2 className="section-title">Bist du dabei?</h2>
          {prio && !mine && (
            <div className={`prio-banner prio-${prio}`}>
              {prio === 'urgent' ? '🚨🚨🚨 Bitte sofort zu- oder absagen!' : '⚠️⏰ Bitte bald zu- oder absagen.'}
            </div>
          )}
          <div className="rsvp-buttons">
            {Object.entries(RSVP).map(([s, label]) => (
              <button key={s} className={`btn rsvp-btn rsvp-${s}` + (mine === s ? ' active' : '')} onClick={() => respond(s)}>
                {{ yes: '✓', maybe: '?', no: '✗' }[s]} {label}
              </button>
            ))}
          </div>
          <div className="member-list mt">
            {members.map((m) => {
              const r = responses.find((x) => x.user_id === m.id)?.status
              return (
                <div key={m.id} className="member">
                  <Avatar id={m.id} name={m.name} size={28} />
                  <span>{m.name}</span>
                  <span className={'badge ml-auto ' + (r ? `rsvp-${r}` : 'badge-muted')}>{r ? RSVP[r] : 'keine Antwort'}</span>
                  {m.id !== userId && <NudgeButton user={m.id} kind="event" id={id} compact />}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {(event.type === 'gig' || event.setlists.length > 0) && (
        <section className="card">
          <div className="section-head">
            <h2 className="section-title">Setlist</h2>
            <button className="btn btn-small" onClick={createSetlist}><Plus width={16} height={16} /> Setlist</button>
          </div>
          {event.setlists.length === 0
            ? <p className="muted small">Noch keine Setlist für diesen Gig.</p>
            : event.setlists.map((s) => (
              <Link key={s.id} to={`/setlists/${s.id}`} className="item">
                <Music width={18} height={18} /> <span className="item-title">{s.name}</span>
              </Link>
            ))}
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2 className="section-title">Wer macht was? {event.tasks.length > 0 && <span className="muted">({openTasks} offen)</span>}</h2>
          <button className="btn btn-small" onClick={() => setTaskDraft({ event_id: id })}><Plus width={16} height={16} /> Aufgabe</button>
        </div>
        {event.tasks.length === 0
          ? <p className="muted small">Noch nichts verteilt. Leg Aufgaben an, z.B. „Merch mitbringen“ oder „Gästeliste schicken“.</p>
          : <div className="list">{event.tasks.map((t) => <TaskItem key={t.id} task={t} onChange={updateTask} />)}</div>}
      </section>

      <Attachments kind="event" parentId={id} />

      <section>
        <h2 className="section-title">Diskussion {event.event_comments.length > 0 && <span className="muted">({event.event_comments.length})</span>}</h2>
        <CommentThread table="event_comments" column="event_id" parentId={id} comments={event.event_comments} reload={reload}
          onMakeTask={taskFromComment} placeholder="Frage, Absprache, Idee… (@ für Erwähnung)" />
      </section>

      <p className="muted small center">Angelegt von {memberName(event.created_by)}</p>

      {editing && <EventForm event={event} onClose={() => setEditing(false)} onSaved={reload} />}
      {taskDraft && <TaskForm defaults={taskDraft} onClose={() => setTaskDraft(null)} onSaved={reload} />}
    </div>
  )
}
