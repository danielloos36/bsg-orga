import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { EVENT_TYPES, RSVP, eventTime, fmtDate } from '../lib/format'
import EventForm from '../components/EventForm'
import { Avatar, ErrorBox, Linkify, Loading } from '../components/ui'
import { Back, Clock, Edit, MapPin, Music, Plus, Trash } from '../components/Icons'

export default function EventDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { userId, members, memberName } = useAuth()
  const [editing, setEditing] = useState(false)

  const { data: event, error, reload, setData } = useQuery(async () =>
    unwrap(await supabase.from('events')
      .select('*, event_responses(user_id, status), setlists(id, name)')
      .eq('id', id).maybeSingle()) ?? false, [id])

  if (error) return <ErrorBox error={error} />
  if (event === null) return <Loading />
  if (!event) return <div className="empty">Diesen Termin gibt es nicht (mehr). <Link to="/termine">Zur Übersicht</Link></div>

  const responses = event.event_responses
  const mine = responses.find((r) => r.user_id === userId)?.status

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

  async function remove() {
    if (!confirm(`„${event.title}“ wirklich löschen?`)) return
    if (await save(supabase.from('events').delete().eq('id', id))) navigate('/termine')
  }

  async function createSetlist() {
    const res = await save(supabase.from('setlists').insert({ name: `Setlist ${event.title}`, event_id: id }).select().single())
    if (res) navigate(`/setlists/${res.id}`)
  }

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
        {event.description && <div className="description"><Linkify text={event.description} /></div>}
      </section>

      {event.type !== 'deadline' && (
        <section className="card">
          <h2 className="section-title">Bist du dabei?</h2>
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

      <p className="muted small center">Angelegt von {memberName(event.created_by)}</p>

      {editing && <EventForm event={event} onClose={() => setEditing(false)} onSaved={reload} />}
    </div>
  )
}
