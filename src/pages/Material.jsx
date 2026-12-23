import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, save, unwrap } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useQuery } from '../lib/hooks'
import { fmtDate } from '../lib/format'
import { fmtSize } from '../lib/attachments'
import { TRASH_DAYS, downloadUrl, fileKind, materialUrls, purgeFiles, purgeOldTrash, uploadMaterial } from '../lib/material'
import { Empty, ErrorBox, Field, Loading, Modal, PageHeader } from '../components/ui'
import * as Icon from '../components/Icons'

const TRASH = 'papierkorb'
const FOLDER_ICONS = { music: Icon.Music, mic: Icon.Mic, camera: Icon.Camera, palette: Icon.Palette, sliders: Icon.Sliders, file: Icon.FileIcon }
const KIND_ICONS = { audio: Icon.Music, video: Icon.Camera, pdf: Icon.FileIcon, archive: Icon.Archive, doc: Icon.FileIcon, image: Icon.Camera }

export default function Material() {
  const { folderId } = useParams()
  const isTrash = folderId === TRASH
  const { data: folders, error, reload: reloadFolders } = useQuery(async () =>
    unwrap(await supabase.from('folders').select('*').order('position').order('name')))

  useEffect(() => { purgeOldTrash().catch(() => {}) }, [])

  if (error) return <ErrorBox error={error} />
  if (!folders) return <Loading />
  if (isTrash) return <Trash folders={folders} />
  const folder = folderId ? folders.find((f) => f.id === folderId) : null
  if (folderId && !folder) return <div className="empty">Diesen Ordner gibt es nicht (mehr). <Link to="/material">Zu Material</Link></div>
  return <FolderView key={folderId ?? 'root'} folder={folder} folders={folders} reloadFolders={reloadFolders} />
}

/** Pfad eines Ordners, z.B. [Pressefotos, 2026] */
function pathOf(folder, folders) {
  const out = []
  for (let f = folder; f; f = folders.find((x) => x.id === f.parent_id)) out.unshift(f)
  return out
}

function FolderView({ folder, folders, reloadFolders }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [editingFolder, setEditingFolder] = useState(null) // 'new' | Ordner
  const [uploads, setUploads] = useState([]) // { id, name, progress, error }
  const [dragging, setDragging] = useState(false)
  const input = useRef(null)
  const subfolders = folders.filter((f) => (f.parent_id ?? null) === (folder?.id ?? null))
  const needle = q.trim()

  const { data: files, reload } = useQuery(async () => {
    if (needle) {
      return unwrap(await supabase.from('files').select('*').is('deleted_at', null)
        .ilike('name', `%${needle.replace(/[%_]/g, '')}%`).order('name').limit(100))
    }
    if (!folder) return []
    return unwrap(await supabase.from('files').select('*').eq('folder_id', folder.id).is('deleted_at', null).order('name'))
  }, [folder?.id, needle])

  // Anzahl Dateien pro Ordner (für die Kacheln)
  const { data: counts, reload: reloadCounts } = useQuery(async () => {
    const rows = unwrap(await supabase.from('files').select('folder_id').is('deleted_at', null))
    return rows.reduce((m, r) => ({ ...m, [r.folder_id]: (m[r.folder_id] ?? 0) + 1 }), {})
  }, [])

  async function upload(list) {
    if (!folder || !list.length) return
    const jobs = list.map((f) => ({ id: crypto.randomUUID(), name: f.name, progress: 0, file: f }))
    setUploads((u) => [...u, ...jobs])
    const patch = (id, ch) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, ...ch } : x)))
    // Nacheinander, damit große Dateien die Leitung nicht gegenseitig ausbremsen
    for (const job of jobs) {
      try {
        await uploadMaterial(folder.id, job.file, (p) => patch(job.id, { progress: p }))
        setUploads((u) => u.filter((x) => x.id !== job.id))
        reload()
      } catch (err) {
        patch(job.id, { error: err.message })
      }
    }
    reloadCounts()
  }

  function onDrop(e) {
    e.preventDefault()
    setDragging(false)
    upload([...e.dataTransfer.files])
  }

  const crumbs = folder ? pathOf(folder, folders) : []
  const totalIn = (f) => {
    const ids = [f.id]
    for (let i = 0; i < ids.length; i++) folders.filter((x) => x.parent_id === ids[i]).forEach((x) => ids.push(x.id))
    return ids.reduce((s, id) => s + (counts?.[id] ?? 0), 0)
  }

  return (
    <div className={'stack material' + (dragging ? ' is-dragging' : '')}
      onDragOver={(e) => { if (folder) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false) }}
      onDrop={onDrop}>
      {folder ? (
        <>
          <div className="detail-nav">
            <nav className="crumbs">
              <Link to="/material">Material</Link>
              {crumbs.slice(0, -1).map((c) => <span key={c.id}> / <Link to={`/material/${c.id}`}>{c.name}</Link></span>)}
            </nav>
            <div className="detail-actions">
              <button className="icon-btn" onClick={() => setEditingFolder(folder)} aria-label="Ordner bearbeiten"><Icon.Edit /></button>
            </div>
          </div>
          <PageHeader title={folder.name} subtitle={folder.description || undefined}
            action={<button className="btn btn-primary" onClick={() => input.current.click()}><Icon.Plus width={18} height={18} /> Hochladen</button>} />
          <input ref={input} type="file" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = '' }} />
        </>
      ) : (
        <PageHeader title="Material" subtitle="Songs, Demos, Fotos und Dokumente der Band" />
      )}

      <div className="search">
        <Icon.Search width={18} height={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Alle Dateien durchsuchen…" />
      </div>

      {uploads.length > 0 && (
        <div className="upload-list">
          {uploads.map((u) => (
            <div key={u.id} className={'upload-row' + (u.error ? ' has-error' : '')}>
              <span className="file-name">{u.name}</span>
              {u.error
                ? <><span className="small">{u.error}</span><button className="icon-btn tiny" onClick={() => setUploads((x) => x.filter((y) => y.id !== u.id))} aria-label="Ausblenden"><Icon.X width={14} height={14} /></button></>
                : <span className="progress"><span style={{ width: `${Math.round(u.progress * 100)}%` }} /></span>}
            </div>
          ))}
        </div>
      )}

      {needle ? (
        <FileList files={files} folders={folders} reload={reload} showFolder emptyText="Keine Datei gefunden." />
      ) : (
        <>
          {(subfolders.length > 0 || folder) && (
            <div className="folder-grid">
              {subfolders.map((f) => {
                const I = FOLDER_ICONS[f.icon] ?? Icon.Folder
                const n = totalIn(f)
                return (
                  <Link key={f.id} to={`/material/${f.id}`} className="folder-tile">
                    <span className="folder-icon"><I width={22} height={22} /></span>
                    <span className="folder-text">
                      <strong>{f.name}</strong>
                      <span className="muted small">{n === 1 ? '1 Datei' : `${n} Dateien`}</span>
                    </span>
                  </Link>
                )
              })}
              <button className="folder-tile folder-new" onClick={() => setEditingFolder('new')}>
                <span className="folder-icon"><Icon.FolderPlus width={22} height={22} /></span>
                <span className="folder-text"><strong>Neuer Ordner</strong></span>
              </button>
            </div>
          )}
          {!folder && subfolders.length === 0 && (
            <Empty>Noch keine Ordner. <button className="link-btn" onClick={() => setEditingFolder('new')}>Ordner anlegen</button></Empty>
          )}
          {folder && (
            <FileList files={files} folders={folders} reload={() => { reload(); reloadCounts() }}
              emptyText="Noch keine Dateien. Tippe auf „Hochladen“ oder zieh Dateien hierher." />
          )}
          {!folder && <Link to={`/material/${TRASH}`} className="trash-link muted small"><Icon.Trash width={16} height={16} /> Papierkorb</Link>}
        </>
      )}

      {editingFolder && (
        <FolderForm folder={editingFolder === 'new' ? null : editingFolder} parent={folder} folders={folders}
          onClose={() => setEditingFolder(null)}
          onSaved={(f) => { reloadFolders(); if (f === null) navigate(folder?.parent_id ? `/material/${folder.parent_id}` : '/material') }} />
      )}
    </div>
  )
}

/** Dateien: Fotos als Raster, alles andere als Liste mit Player für Audio */
function FileList({ files, folders, reload, showFolder, emptyText }) {
  const { memberName } = useAuth()
  const [urls, setUrls] = useState({})
  const [viewing, setViewing] = useState(null)
  const [playing, setPlaying] = useState(null)
  const [editing, setEditing] = useState(null)

  const paths = useMemo(() => (files ?? []).map((f) => (fileKind(f) === 'image' ? f.thumb_path ?? f.path : f.path)), [files])
  useEffect(() => {
    if (paths.length) materialUrls(paths).then((u) => setUrls((prev) => ({ ...prev, ...u }))).catch(() => {})
  }, [paths])

  if (!files) return <Loading />
  if (!files.length) return <Empty>{emptyText}</Empty>

  async function open(f) {
    const kind = fileKind(f)
    if (kind === 'image') return setViewing(f)
    if (kind === 'audio') return setPlaying((p) => (p === f.id ? null : f.id))
    if (kind === 'pdf' || kind === 'video') {
      // Fenster sofort öffnen: Nach dem Warten auf den Link blockieren Handy-Browser das Pop-up sonst
      const win = window.open('', '_blank')
      try {
        const u = (await materialUrls([f.path]))[f.path]
        if (!u) throw new Error('Kein Link')
        if (win) { win.opener = null; win.location.href = u } else window.location.href = u
      } catch {
        win?.close()
        alert('Die Datei konnte nicht geöffnet werden.')
      }
      return
    }
    window.location.href = await downloadUrl(f)
  }

  const images = files.filter((f) => fileKind(f) === 'image')
  const others = files.filter((f) => fileKind(f) !== 'image')
  const folderName = (id) => folders.find((x) => x.id === id)?.name

  return (
    <>
      {images.length > 0 && (
        <div className="photo-grid">
          {images.map((f) => (
            <button key={f.id} className="photo" onClick={() => open(f)} aria-label={f.name}>
              {urls[f.thumb_path ?? f.path] ? <img src={urls[f.thumb_path ?? f.path]} alt={f.name} loading="lazy" /> : <span className="thumb-ph" />}
            </button>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className="file-list">
          {others.map((f) => {
            const I = KIND_ICONS[fileKind(f)]
            return (
              <div key={f.id} className="file-item">
                <div className="file-row">
                  <button className="file-open" onClick={() => open(f)}>
                    <span className={'file-icon kind-' + fileKind(f)}>{fileKind(f) === 'audio' && playing === f.id ? <Icon.X width={18} height={18} /> : <I width={18} height={18} />}</span>
                    <span className="file-text">
                      <span className="file-name">{f.name}</span>
                      <span className="muted small">
                        {showFolder && folderName(f.folder_id) ? `${folderName(f.folder_id)} · ` : ''}{fmtSize(f.size)} · {memberName(f.created_by)} · {fmtDate(f.created_at)}
                      </span>
                    </span>
                  </button>
                  <button className="icon-btn" onClick={() => setEditing(f)} aria-label="Optionen"><Icon.More /></button>
                </div>
                {playing === f.id && urls[f.path] && <audio className="player" src={urls[f.path]} controls autoPlay preload="metadata" />}
              </div>
            )
          })}
        </div>
      )}

      {viewing && (
        <PhotoViewer file={viewing} onClose={() => setViewing(null)}
          onOptions={() => { setEditing(viewing); setViewing(null) }} />
      )}
      {editing && <FileSheet file={editing} folders={folders} onClose={() => setEditing(null)} onChanged={reload} />}
    </>
  )
}

function PhotoViewer({ file, onClose, onOptions }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { materialUrls([file.path]).then((u) => setUrl(u[file.path])).catch(() => {}) }, [file.path])
  return (
    <div className="lightbox" onClick={onClose}>
      {url ? <img src={url} alt={file.name} onClick={(e) => e.stopPropagation()} /> : <Loading />}
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <span className="small file-name">{file.name}</span>
        <button className="btn btn-small" onClick={async () => { window.location.href = await downloadUrl(file) }}><Icon.Download width={16} height={16} /> Laden</button>
        <button className="icon-btn" onClick={onOptions} aria-label="Optionen"><Icon.More /></button>
        <button className="icon-btn" onClick={onClose} aria-label="Schließen"><Icon.X /></button>
      </div>
    </div>
  )
}

/** Umbenennen, Verschieben, Herunterladen, in den Papierkorb */
function FileSheet({ file, folders, onClose, onChanged }) {
  const { userId } = useAuth()
  const [name, setName] = useState(file.name)
  const [folderId, setFolderId] = useState(file.folder_id)
  const options = folders.map((f) => ({ id: f.id, label: pathOf(f, folders).map((x) => x.name).join(' / ') }))
    .sort((a, b) => a.label.localeCompare(b.label, 'de'))

  async function submit(e) {
    e.preventDefault()
    if (await save(supabase.from('files').update({ name: name.trim() || file.name, folder_id: folderId }).eq('id', file.id))) {
      onChanged(); onClose()
    }
  }
  async function trash() {
    if (await save(supabase.from('files').update({ deleted_at: new Date().toISOString(), deleted_by: userId }).eq('id', file.id))) {
      onChanged(); onClose()
    }
  }

  return (
    <Modal title="Datei" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Ordner">
          <select value={folderId} onChange={(e) => setFolderId(e.target.value)}>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </Field>
        <p className="muted small">{fmtSize(file.size)} · {file.mime_type || 'unbekannter Typ'}</p>
        <div className="form-actions">
          <button type="button" className="btn btn-danger-ghost mr-auto" onClick={trash}><Icon.Trash width={16} height={16} /> Papierkorb</button>
          <button type="button" className="btn" onClick={async () => { window.location.href = await downloadUrl(file) }}><Icon.Download width={16} height={16} /> Laden</button>
          <button className="btn btn-primary">Speichern</button>
        </div>
      </form>
    </Modal>
  )
}

function FolderForm({ folder, parent, folders, onClose, onSaved }) {
  const [name, setName] = useState(folder?.name ?? '')
  const [description, setDescription] = useState(folder?.description ?? '')

  async function submit(e) {
    e.preventDefault()
    const payload = { name: name.trim(), description: description.trim() }
    const q = folder
      ? supabase.from('folders').update(payload).eq('id', folder.id)
      : supabase.from('folders').insert({ ...payload, parent_id: parent?.id ?? null })
    const res = await save(q.select().single())
    if (res) { onSaved(res); onClose() }
  }

  async function remove() {
    if (folders.some((f) => f.parent_id === folder.id)) return alert('Der Ordner enthält noch Unterordner. Bitte erst diese löschen oder verschieben.')
    const { data: inside } = await supabase.from('files').select('id, path, thumb_path, deleted_at').eq('folder_id', folder.id)
    if (inside?.some((f) => !f.deleted_at)) return alert('Der Ordner enthält noch Dateien. Bitte erst verschieben oder in den Papierkorb legen.')
    if (!confirm(`Ordner „${folder.name}“ löschen?`)) return
    await purgeFiles(inside ?? []) // Dateien aus dem Papierkorb, die noch in diesem Ordner lagen
    if (await save(supabase.from('folders').delete().eq('id', folder.id))) { onSaved(null); onClose() }
  }

  return (
    <Modal title={folder ? 'Ordner bearbeiten' : 'Neuer Ordner'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        {!folder && parent && <p className="muted small">in „{parent.name}“</p>}
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="z.B. Fotoshooting 2026" /></Field>
        <Field label="Beschreibung" hint="Optional"><input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="form-actions">
          {folder && <button type="button" className="btn btn-danger-ghost mr-auto" onClick={remove}>Löschen</button>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button className="btn btn-primary">Speichern</button>
        </div>
      </form>
    </Modal>
  )
}

function Trash({ folders }) {
  const { memberName } = useAuth()
  const { data: files, error, reload } = useQuery(async () =>
    unwrap(await supabase.from('files').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false })))

  async function restore(f) {
    if (await save(supabase.from('files').update({ deleted_at: null, deleted_by: null }).eq('id', f.id))) reload()
  }
  async function destroy(f) {
    if (!confirm(`„${f.name}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return
    await purgeFiles([f]); reload()
  }
  const daysLeft = (f) => Math.max(0, TRASH_DAYS - Math.floor((Date.now() - new Date(f.deleted_at)) / 86400000))

  return (
    <div className="stack">
      <div className="detail-nav"><Link to="/material" className="back-link"><Icon.Back width={18} height={18} /> Material</Link></div>
      <PageHeader title="Papierkorb" subtitle={`Gelöschte Dateien bleiben ${TRASH_DAYS} Tage hier und können wiederhergestellt werden.`} />
      {error && <ErrorBox error={error} />}
      {!files && !error && <Loading />}
      {files && (files.length === 0 ? <Empty>Der Papierkorb ist leer.</Empty> : (
        <div className="file-list">
          {files.map((f) => (
            <div key={f.id} className="file-row">
              <span className="file-text">
                <span className="file-name">{f.name}</span>
                <span className="muted small">
                  aus {folders.find((x) => x.id === f.folder_id)?.name ?? '?'} · gelöscht von {memberName(f.deleted_by)} · noch {daysLeft(f)} Tage
                </span>
              </span>
              <button className="btn btn-small" onClick={() => restore(f)}><Icon.Restore width={16} height={16} /> Zurück</button>
              <button className="icon-btn" onClick={() => destroy(f)} aria-label="Endgültig löschen"><Icon.Trash width={18} height={18} /></button>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
