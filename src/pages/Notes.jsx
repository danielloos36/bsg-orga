import { useState } from 'react'
import { supabase, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { NOTE_CATEGORIES, fmtDate } from '../lib/format'
import NoteForm from '../components/NoteForm'
import { Empty, ErrorBox, Linkify, Loading, PageHeader } from '../components/ui'
import { Link as LinkIcon, Paperclip, Pin, Plus, Search } from '../components/Icons'

export default function Notes() {
  const { memberName } = useAuth()
  const [category, setCategory] = useState('Alle')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null)

  const { data: notes, error, reload } = useQuery(async () =>
    unwrap(await supabase.from('notes').select('*, attachments(count)')
      .order('pinned', { ascending: false }).order('updated_at', { ascending: false })))

  const needle = q.trim().toLowerCase()
  const visible = (notes ?? []).filter((n) =>
    (category === 'Alle' || n.category === category) &&
    (!needle || n.title.toLowerCase().includes(needle) || n.body.toLowerCase().includes(needle)))

  return (
    <div className="stack">
      <PageHeader
        title="Notizen & Links"
        action={<button className="btn btn-primary" onClick={() => setEditing('new')}><Plus width={18} height={18} /> Neu</button>}
      />
      <div className="search">
        <Search width={18} height={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Notizen durchsuchen…" />
      </div>
      <div className="chip-row">
        {['Alle', ...NOTE_CATEGORIES].map((c) => (
          <button key={c} className={'chip' + (category === c ? ' active' : '')} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </div>

      {error && <ErrorBox error={error} />}
      {!notes && !error && <Loading />}
      {notes && (visible.length === 0
        ? <Empty>{notes.length ? 'Nichts gefunden.' : 'Noch keine Notizen. Hier passen Kontakte, Technik-Rider, Zugangsdaten zum Proberaum, Links zu Drive & Co. rein.'}</Empty>
        : (
          <div className="note-grid">
            {visible.map((n) => (
              <article key={n.id} className={'note' + (n.pinned ? ' pinned' : '')} onClick={() => setEditing(n)}>
                <div className="note-head">
                  <h3>{n.title}</h3>
                  {n.pinned && <Pin width={16} height={16} className="note-pin" />}
                </div>
                <span className="badge badge-muted">{n.category}</span>
                {n.body && <div className="note-body"><Linkify text={n.body} /></div>}
                {n.url && (
                  <a href={n.url} target="_blank" rel="noreferrer" className="note-link" onClick={(e) => e.stopPropagation()}>
                    <LinkIcon width={16} height={16} /> {n.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}
                  </a>
                )}
                <div className="note-foot muted small">
                  {memberName(n.created_by)} · {fmtDate(n.updated_at)}
                  {n.attachments?.[0]?.count > 0 && <span className="inline-icon"><Paperclip width={14} height={14} /> {n.attachments[0].count}</span>}
                </div>
              </article>
            ))}
          </div>
        ))}

      {editing && <NoteForm note={editing === 'new' ? null : editing} onClose={() => { setEditing(null); reload() }} onSaved={reload} />}
    </div>
  )
}
