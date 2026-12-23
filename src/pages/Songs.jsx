import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useQuery } from '../lib/hooks'
import { SONG_STATUS, fmtDate, fmtDuration } from '../lib/format'
import SongForm from '../components/SongForm'
import { Empty, ErrorBox, Field, Loading, Modal, PageHeader, Segmented } from '../components/ui'
import { Link as LinkIcon, Plus, Search } from '../components/Icons'

export default function Songs() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'songs'

  return (
    <div className="stack">
      <PageHeader title="Songs" />
      <Segmented value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })}
        options={[['songs', 'Songs'], ['setlists', 'Setlists']]} />
      {tab === 'songs' ? <SongList /> : <SetlistList />}
    </div>
  )
}

function SongList() {
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null) // null | 'new' | song

  const { data: songs, error, reload } = useQuery(async () =>
    unwrap(await supabase.from('songs').select('*').order('title')))

  const needle = q.trim().toLowerCase()
  const visible = (songs ?? []).filter((s) =>
    (filter === 'all' || s.status === filter) &&
    (!needle || s.title.toLowerCase().includes(needle) || s.artist.toLowerCase().includes(needle)))
  const countOf = (st) => (songs ?? []).filter((s) => s.status === st).length

  return (
    <>
      <div className="filters">
        <div className="search">
          <Search width={18} height={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Song suchen…" />
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus width={18} height={18} /> Song</button>
      </div>
      <div className="chip-row">
        <button className={'chip' + (filter === 'all' ? ' active' : '')} onClick={() => setFilter('all')}>Alle {songs?.length ?? ''}</button>
        {Object.entries(SONG_STATUS).map(([v, l]) => (
          <button key={v} className={`chip song-${v}` + (filter === v ? ' active' : '')} onClick={() => setFilter(v)}>
            {l} {songs ? countOf(v) : ''}
          </button>
        ))}
      </div>

      {error && <ErrorBox error={error} />}
      {!songs && !error && <Loading />}
      {songs && (
        <div className="list">
          {visible.length === 0
            ? <Empty>{songs.length ? 'Keine Songs gefunden.' : 'Noch keine Songs. Leg euren ersten an!'}</Empty>
            : visible.map((s) => (
              <div key={s.id} className="item song-item" role="button" tabIndex={0}
                onClick={() => setEditing(s)} onKeyDown={(e) => e.key === 'Enter' && setEditing(s)}>
                <div className="item-body">
                  <div className="item-title">{s.title}{s.artist && <span className="muted"> · {s.artist}</span>}</div>
                  <div className="item-meta">
                    <span className={`badge song-${s.status}`}>{SONG_STATUS[s.status]}</span>
                    {s.song_key && <span>{s.song_key}</span>}
                    {s.bpm && <span>{s.bpm} BPM</span>}
                    {s.duration_sec != null && <span>{fmtDuration(s.duration_sec)}</span>}
                  </div>
                </div>
                {s.link && (
                  <a href={s.link} target="_blank" rel="noreferrer" className="icon-btn" onClick={(e) => e.stopPropagation()} aria-label="Link öffnen">
                    <LinkIcon width={18} height={18} />
                  </a>
                )}
              </div>
            ))}
        </div>
      )}

      {editing && <SongForm song={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={reload} />}
    </>
  )
}

function SetlistList() {
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const { data: setlists, error } = useQuery(async () =>
    unwrap(await supabase.from('setlists')
      .select('*, events(id, title, starts_at), setlist_songs(songs(duration_sec))')
      .order('created_at', { ascending: false })))

  return (
    <>
      <div className="filters">
        <span className="muted small">Setlists für Gigs und Proben</span>
        <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus width={18} height={18} /> Setlist</button>
      </div>
      {error && <ErrorBox error={error} />}
      {!setlists && !error && <Loading />}
      {setlists && (
        <div className="list">
          {setlists.length === 0
            ? <Empty>Noch keine Setlists.</Empty>
            : setlists.map((s) => {
              const total = s.setlist_songs.reduce((sum, x) => sum + (x.songs?.duration_sec ?? 0), 0)
              return (
                <Link key={s.id} to={`/setlists/${s.id}`} className="item">
                  <div className="item-body">
                    <div className="item-title">{s.name}</div>
                    <div className="item-meta">
                      <span>{s.setlist_songs.length} Songs</span>
                      {total > 0 && <span>{fmtDuration(total)} min</span>}
                      {s.events && <span className="badge type-gig">{s.events.title} · {fmtDate(s.events.starts_at)}</span>}
                    </div>
                  </div>
                </Link>
              )
            })}
        </div>
      )}
      {creating && <SetlistForm onClose={() => setCreating(false)} onSaved={(s) => navigate(`/setlists/${s.id}`)} />}
    </>
  )
}

/** Name + optional verknüpfter Termin. Wird auch auf der Setlist-Seite zum Bearbeiten genutzt. */
export function SetlistForm({ setlist, onClose, onSaved }) {
  const [name, setName] = useState(setlist?.name ?? '')
  const [eventId, setEventId] = useState(setlist?.event_id ?? '')
  const { data: events } = useQuery(async () =>
    unwrap(await supabase.from('events').select('id, title, starts_at')
      .in('type', ['gig', 'rehearsal']).gte('starts_at', new Date(Date.now() - 30 * 86400000).toISOString())
      .order('starts_at')))
  // Ein älterer, schon verknüpfter Termin muss auswählbar bleiben, sonst ginge die Verknüpfung beim Speichern verloren
  const current = setlist?.events
  const eventOptions = current && events && !events.some((ev) => ev.id === current.id) ? [current, ...events] : events ?? []

  async function submit(e) {
    e.preventDefault()
    const payload = { name: name.trim(), event_id: eventId || null }
    const query = setlist
      ? supabase.from('setlists').update(payload).eq('id', setlist.id)
      : supabase.from('setlists').insert(payload)
    const res = await save(query.select().single())
    if (res) {
      onClose()
      onSaved?.(res)
    }
  }

  return (
    <Modal title={setlist ? 'Setlist bearbeiten' : 'Neue Setlist'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus={!setlist} placeholder="z.B. Sommerfest 2027" />
        </Field>
        <Field label="Für Termin" hint="Optional">
          <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">Kein Termin</option>
            {eventOptions.map((ev) => <option key={ev.id} value={ev.id}>{fmtDate(ev.starts_at)} – {ev.title}</option>)}
          </select>
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className="btn btn-primary">Speichern</button>
        </div>
      </form>
    </Modal>
  )
}
