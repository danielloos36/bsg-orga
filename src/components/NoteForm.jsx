import { useState } from 'react'
import { supabase, save } from '../lib/supabase'
import { NOTE_CATEGORIES } from '../lib/format'
import { Field, Modal } from './ui'
import Attachments from './Attachments'
import { removeFilesOf } from '../lib/attachments'

export default function NoteForm({ note, onClose, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    title: note?.title ?? '',
    body: note?.body ?? '',
    url: note?.url ?? '',
    category: note?.category ?? 'Allgemein',
    pinned: note?.pinned ?? false,
  })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    const payload = { ...form, title: form.title.trim(), url: form.url.trim() }
    const query = note
      ? supabase.from('notes').update(payload).eq('id', note.id)
      : supabase.from('notes').insert(payload)
    const res = await save(query.select().single())
    setBusy(false)
    if (res) {
      onSaved?.(res)
      onClose()
    }
  }

  async function remove() {
    if (!confirm(`„${note.title}“ wirklich löschen?`)) return
    await removeFilesOf('note', note.id)
    if (await save(supabase.from('notes').delete().eq('id', note.id))) {
      onSaved?.(null)
      onClose()
    }
  }

  return (
    <Modal title={note ? 'Notiz bearbeiten' : 'Neue Notiz'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Titel">
          <input value={form.title} onChange={set('title')} required autoFocus={!note} placeholder="z.B. Kontakt Tontechniker" />
        </Field>
        <Field label="Kategorie">
          <div className="chip-row">
            {NOTE_CATEGORIES.map((c) => (
              <button type="button" key={c} className={'chip' + (form.category === c ? ' active' : '')}
                onClick={() => setForm((f) => ({ ...f, category: c }))}>{c}</button>
            ))}
          </div>
        </Field>
        <Field label="Inhalt">
          <textarea value={form.body} onChange={set('body')} rows={7} placeholder="Text, Telefonnummern, Listen …" />
        </Field>
        <Field label="Link" hint="z.B. Google Drive, Dropbox, Website">
          <input type="url" value={form.url} onChange={set('url')} placeholder="https://" />
        </Field>
        <label className="checkbox">
          <input type="checkbox" checked={form.pinned} onChange={(e) => setForm((f) => ({ ...f, pinned: e.target.checked }))} />
          Oben anheften
        </label>
        {note
          ? <Attachments kind="note" parentId={note.id} bare />
          : <p className="muted small">Fotos und PDFs kannst du nach dem Speichern anhängen.</p>}
        <div className="form-actions">
          {note && <button type="button" className="btn btn-danger-ghost mr-auto" onClick={remove}>Löschen</button>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Speichert…' : 'Speichern'}</button>
        </div>
      </form>
    </Modal>
  )
}
