import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useQuery } from '../lib/hooks'
import { SONG_STATUS, fmtDate, fmtDuration } from '../lib/format'
import { Empty, ErrorBox, Loading } from '../components/ui'
import { Back, Down, Edit, Plus, Printer, Trash, Up, X } from '../components/Icons'
import { SetlistForm } from './Songs'

export default function SetlistDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState('')

  const { data, error, reload, setData } = useQuery(async () => {
    const [setlist, items, songs] = await Promise.all([
      supabase.from('setlists').select('*, events(id, title, starts_at)').eq('id', id).maybeSingle(),
      supabase.from('setlist_songs').select('id, position, song_id, songs(*)').eq('setlist_id', id).order('position'),
      supabase.from('songs').select('id, title, status').order('title'),
    ])
    return { setlist: unwrap(setlist), items: unwrap(items), songs: unwrap(songs) }
  }, [id])

  if (error) return <ErrorBox error={error} />
  if (!data) return <Loading />
  const { setlist, items, songs } = data
  if (!setlist) return <div className="empty">Diese Setlist gibt es nicht (mehr). <Link to="/songs?tab=setlists">Zur Übersicht</Link></div>

  const total = items.reduce((sum, it) => sum + (it.songs?.duration_sec ?? 0), 0)
  const inList = new Set(items.map((it) => it.song_id))
  const available = songs.filter((s) => !inList.has(s.id))

  async function persistOrder(next) {
    setData((d) => ({ ...d, items: next }))
    const ok = await save(supabase.from('setlist_songs').upsert(
      next.map((it, i) => ({ id: it.id, setlist_id: id, song_id: it.song_id, position: i }))))
    if (!ok) reload()
  }

  function move(i, dir) {
    const j = i + dir
    if (j < 0 || j >= items.length) return
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]]
    persistOrder(next)
  }

  async function removeItem(it) {
    setData((d) => ({ ...d, items: d.items.filter((x) => x.id !== it.id) }))
    if (!(await save(supabase.from('setlist_songs').delete().eq('id', it.id)))) reload()
  }

  async function addSong(e) {
    e.preventDefault()
    if (!adding) return
    const position = items.length ? Math.max(...items.map((x) => x.position)) + 1 : 0
    if (await save(supabase.from('setlist_songs').insert({ setlist_id: id, song_id: adding, position }))) {
      setAdding('')
      reload()
    }
  }

  async function remove() {
    if (!confirm(`Setlist „${setlist.name}“ wirklich löschen? (Die Songs bleiben erhalten.)`)) return
    if (await save(supabase.from('setlists').delete().eq('id', id))) navigate('/songs?tab=setlists')
  }

  return (
    <div className="stack">
      <div className="detail-nav no-print">
        <Link to="/songs?tab=setlists" className="back-link"><Back width={18} height={18} /> Setlists</Link>
        <div className="detail-actions">
          <button className="icon-btn" onClick={() => window.print()} aria-label="Drucken"><Printer /></button>
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Bearbeiten"><Edit /></button>
          <button className="icon-btn danger" onClick={remove} aria-label="Löschen"><Trash /></button>
        </div>
      </div>

      <div className="setlist-head">
        <h1 className="detail-title">{setlist.name}</h1>
        <div className="item-meta">
          <span>{items.length} Songs</span>
          {total > 0 && <span>Gesamt {fmtDuration(total)} min</span>}
          {setlist.events && (
            <Link to={`/termine/${setlist.events.id}`} className="badge type-gig">
              {setlist.events.title} · {fmtDate(setlist.events.starts_at)}
            </Link>
          )}
        </div>
      </div>

      <ol className="setlist">
        {items.length === 0 && <Empty>Noch keine Songs. Füg unten welche hinzu.</Empty>}
        {items.map((it, i) => (
          <li key={it.id} className="setlist-row">
            <span className="setlist-num">{i + 1}</span>
            <div className="item-body">
              <div className="item-title">{it.songs?.title}</div>
              <div className="item-meta">
                {it.songs?.song_key && <span>{it.songs.song_key}</span>}
                {it.songs?.bpm && <span>{it.songs.bpm} BPM</span>}
                {it.songs?.duration_sec != null && <span>{fmtDuration(it.songs.duration_sec)}</span>}
                {it.songs?.status !== 'ready' && <span className={`badge song-${it.songs?.status} no-print`}>{SONG_STATUS[it.songs?.status]}</span>}
              </div>
            </div>
            <div className="setlist-actions no-print">
              <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Nach oben"><Up /></button>
              <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Nach unten"><Down /></button>
              <button className="icon-btn danger" onClick={() => removeItem(it)} aria-label="Entfernen"><X /></button>
            </div>
          </li>
        ))}
      </ol>

      <form onSubmit={addSong} className="add-song no-print">
        <select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Song auswählen">
          <option value="">{available.length ? 'Song hinzufügen…' : 'Alle Songs sind schon drin'}</option>
          {available.map((s) => <option key={s.id} value={s.id}>{s.title}{s.status !== 'ready' ? ` (${SONG_STATUS[s.status]})` : ''}</option>)}
        </select>
        <button className="btn btn-primary" disabled={!adding}><Plus width={18} height={18} /> Hinzufügen</button>
      </form>
      {songs.length === 0 && <p className="muted small no-print">Lege zuerst Songs im Tab <Link to="/songs">Songs</Link> an.</p>}

      {editing && <SetlistForm setlist={setlist} onClose={() => setEditing(false)} onSaved={reload} />}
    </div>
  )
}
