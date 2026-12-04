import { useEffect, useRef, useState } from 'react'
import { supabase, save, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { ACCEPT, BUCKET, PARENT_COLUMN, fmtSize, isImage, signedUrls, uploadAttachment } from '../lib/attachments'
import { fmtDate } from '../lib/format'
import { FileIcon, Paperclip, Trash, X } from './Icons'

/**
 * Anhänge (Fotos, PDFs) eines Eintrags: Liste, Hochladen, Vorschau, Löschen.
 * kind: 'task' | 'note' | 'event'
 */
export default function Attachments({ kind, parentId, title = 'Anhänge', bare = false }) {
  const { memberName } = useAuth()
  const input = useRef(null)
  const [uploading, setUploading] = useState(0)
  const [urls, setUrls] = useState({})
  const [viewing, setViewing] = useState(null)

  const { data: items, error, reload } = useQuery(async () =>
    unwrap(await supabase.from('attachments').select('*')
      .eq(PARENT_COLUMN[kind], parentId).order('created_at')), [kind, parentId])

  const paths = (items ?? []).map((a) => a.path).join('|')
  useEffect(() => {
    if (!paths) return
    signedUrls(paths.split('|')).then(setUrls).catch(() => {})
  }, [paths])

  async function onFiles(e) {
    const files = [...e.target.files]
    e.target.value = ''
    if (!files.length) return
    setUploading((n) => n + files.length)
    const failed = []
    await Promise.all(files.map(async (f) => {
      try { await uploadAttachment(kind, parentId, f) } catch (err) { failed.push(`${f.name}: ${err.message}`) }
      setUploading((n) => n - 1)
    }))
    if (failed.length) alert('Nicht hochgeladen:\n' + failed.join('\n'))
    reload()
  }

  async function remove(a) {
    if (!confirm(`„${a.name}“ löschen?`)) return
    await supabase.storage.from(BUCKET).remove([a.path])
    if (await save(supabase.from('attachments').delete().eq('id', a.id))) reload()
  }

  const images = (items ?? []).filter(isImage)
  const files = (items ?? []).filter((a) => !isImage(a))

  const content = (
    <>
      <div className="section-head">
        <h2 className="section-title">{title} {items?.length > 0 && <span className="muted">({items.length})</span>}</h2>
        <button type="button" className="btn btn-small" onClick={() => input.current.click()} disabled={uploading > 0}>
          <Paperclip width={16} height={16} /> {uploading ? `Lädt hoch… (${uploading})` : 'Anhängen'}
        </button>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={onFiles} />
      </div>

      {error && <p className="alert alert-error">Anhänge konnten nicht geladen werden: {error.message}</p>}
      {items?.length === 0 && !uploading && <p className="muted small">Fotos oder PDFs, z.B. Flyer, Verträge, Bühnenplan.</p>}

      {images.length > 0 && (
        <div className="thumbs">
          {images.map((a) => (
            <button type="button" key={a.id} className="thumb" onClick={() => setViewing(a)} aria-label={a.name}>
              {urls[a.path] ? <img src={urls[a.path]} alt={a.name} loading="lazy" /> : <span className="thumb-ph" />}
            </button>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <div className="file-list">
          {files.map((a) => (
            <div key={a.id} className="file-row">
              <FileIcon width={20} height={20} />
              <a href={urls[a.path]} target="_blank" rel="noreferrer" className="file-name">{a.name}</a>
              <span className="muted small">{fmtSize(a.size)}</span>
              <button type="button" className="icon-btn tiny" onClick={() => remove(a)} aria-label="Anhang löschen"><Trash width={14} height={14} /></button>
            </div>
          ))}
        </div>
      )}

      {viewing && (
        <div className="lightbox" onClick={() => setViewing(null)}>
          <img src={urls[viewing.path]} alt={viewing.name} onClick={(e) => e.stopPropagation()} />
          <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span className="small">{memberName(viewing.created_by)} · {fmtDate(viewing.created_at)}</span>
            <a className="btn btn-small" href={urls[viewing.path]} target="_blank" rel="noreferrer">Original öffnen</a>
            <button type="button" className="btn btn-small btn-danger-ghost" onClick={() => { setViewing(null); remove(viewing) }}>
              <Trash width={16} height={16} /> Löschen
            </button>
            <button type="button" className="icon-btn" onClick={() => setViewing(null)} aria-label="Schließen"><X /></button>
          </div>
        </div>
      )}
    </>
  )

  return bare ? <div className="attachments">{content}</div> : <section className="card attachments">{content}</section>
}
