import { useState } from 'react'
import { supabase, save } from '../lib/supabase'
import { SONG_STATUS, fmtDuration, parseDuration } from '../lib/format'
import { Field, Modal } from './ui'

export default function SongForm({ song, onClose, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    title: song?.title ?? '',
    artist: song?.artist ?? '',
    status: song?.status ?? 'learning',
    song_key: song?.song_key ?? '',
    bpm: song?.bpm ?? '',
    duration: song?.duration_sec != null ? fmtDuration(song.duration_sec) : '',
    link: song?.link ?? '',
    notes: song?.notes ?? '',
  })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    const duration = parseDuration(form.duration)
    if (Number.isNaN(duration)) return alert('Bitte die Dauer als Minuten:Sekunden angeben, z.B. 3:45')
    const { duration: _d, ...rest } = form
    const payload = {
      ...rest,
      title: form.title.trim(),
      artist: form.artist.trim(),
      song_key: form.song_key.trim(),
      bpm: form.bpm === '' ? null : Number(form.bpm),
      duration_sec: duration,
      link: form.link.trim(),
    }
    setBusy(true)
    const query = song
      ? supabase.from('songs').update(payload).eq('id', song.id)
      : supabase.from('songs').insert(payload)
    const res = await save(query.select().single())
    setBusy(false)
    if (res) {
      onSaved?.(res)
      onClose()
    }
  }

  async function remove() {
    if (!confirm(`„${song.title}“ wirklich löschen? Der Song verschwindet auch aus allen Setlists.`)) return
    if (await save(supabase.from('songs').delete().eq('id', song.id))) {
      onSaved?.(null)
      onClose()
    }
  }

  return (
    <Modal title={song ? 'Song bearbeiten' : 'Neuer Song'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Titel">
          <input value={form.title} onChange={set('title')} required autoFocus={!song} />
        </Field>
        <Field label="Original-Interpret" hint="Nur bei Covern">
          <input value={form.artist} onChange={set('artist')} />
        </Field>
        <Field label="Status">
          <div className="chip-row">
            {Object.entries(SONG_STATUS).map(([v, l]) => (
              <button type="button" key={v} className={`chip song-${v}` + (form.status === v ? ' active' : '')}
                onClick={() => setForm((f) => ({ ...f, status: v }))}>{l}</button>
            ))}
          </div>
        </Field>
        <div className="form-row form-row-3">
          <Field label="Tonart">
            <input value={form.song_key} onChange={set('song_key')} placeholder="Am" />
          </Field>
          <Field label="BPM">
            <input type="number" inputMode="numeric" min="20" max="400" value={form.bpm} onChange={set('bpm')} />
          </Field>
          <Field label="Dauer">
            <input value={form.duration} onChange={set('duration')} placeholder="3:45" inputMode="numeric" />
          </Field>
        </div>
        <Field label="Link" hint="Demo, Lyrics, Noten …">
          <input type="url" value={form.link} onChange={set('link')} placeholder="https://" />
        </Field>
        <Field label="Notizen">
          <textarea value={form.notes} onChange={set('notes')} rows={3} placeholder="Struktur, Einsätze, Effekte …" />
        </Field>
        <div className="form-actions">
          {song && <button type="button" className="btn btn-danger-ghost mr-auto" onClick={remove}>Löschen</button>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Speichert…' : 'Speichern'}</button>
        </div>
      </form>
    </Modal>
  )
}
