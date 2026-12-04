import { supabase } from './supabase'
import { compressImage } from './attachments'

export const MATERIAL_BUCKET = 'material'
export const TRASH_DAYS = 30

/** Grobe Dateiart für Icon und Darstellung */
export function fileKind(f) {
  const t = f.mime_type || ''
  const ext = f.name.split('.').pop().toLowerCase()
  if (t.startsWith('image/') && !/svg/.test(t)) return 'image'
  if (t.startsWith('audio/') || ['mp3', 'wav', 'aif', 'aiff', 'm4a', 'flac', 'ogg'].includes(ext)) return 'audio'
  if (t.startsWith('video/') || ['mp4', 'mov'].includes(ext)) return 'video'
  if (t === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (['zip', 'rar', '7z'].includes(ext)) return 'archive'
  return 'doc'
}

const safeName = (name) =>
  name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80) || 'datei'

/** Upload per XHR, damit es einen Fortschritt gibt (WAVs können groß sein). */
async function putObject(path, file, onProgress) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const url = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/${MATERIAL_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('apikey', import.meta.env.VITE_SUPABASE_ANON_KEY)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => {
      if (xhr.status < 300) return resolve()
      let msg = xhr.responseText
      try { msg = JSON.parse(xhr.responseText).message ?? msg } catch { /* Text lassen */ }
      if (xhr.status === 413 || /maximum allowed size|too large/i.test(msg)) msg = 'Die Datei ist zu groß für den aktuellen Supabase-Tarif.'
      reject(new Error(msg))
    }
    xhr.onerror = () => reject(new Error('Netzwerkfehler beim Hochladen.'))
    xhr.send(file)
  })
}

/** Lädt eine Datei in einen Ordner hoch (Original, bei Fotos zusätzlich ein kleines Vorschaubild). */
export async function uploadMaterial(folderId, file, onProgress) {
  const base = `${folderId}/${crypto.randomUUID()}`
  const path = `${base}-${safeName(file.name)}`
  await putObject(path, file, onProgress)

  let thumb_path = null
  if (fileKind({ name: file.name, mime_type: file.type }) === 'image') {
    const small = await compressImage(file, 480, 0.75)
    if (small !== file) {
      thumb_path = `${base}-thumb.jpg`
      try { await putObject(thumb_path, small) } catch { thumb_path = null }
    }
  }

  const { error } = await supabase.from('files').insert({
    folder_id: folderId, name: file.name, path, thumb_path, mime_type: file.type || '', size: file.size,
  })
  if (error) {
    await supabase.storage.from(MATERIAL_BUCKET).remove([path, thumb_path].filter(Boolean))
    throw error
  }
}

/** Links zum Anzeigen (1 Stunde gültig) für mehrere Pfade */
export async function materialUrls(paths) {
  if (!paths.length) return {}
  const { data, error } = await supabase.storage.from(MATERIAL_BUCKET).createSignedUrls(paths, 60 * 60)
  if (error) throw error
  return Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]))
}

/** Link, der die Datei mit ihrem Originalnamen herunterlädt */
export async function downloadUrl(f) {
  const { data, error } = await supabase.storage.from(MATERIAL_BUCKET).createSignedUrl(f.path, 60 * 10, { download: f.name })
  if (error) throw error
  return data.signedUrl
}

/** Dateien endgültig löschen (Speicher + Eintrag) */
export async function purgeFiles(files) {
  if (!files.length) return
  const paths = files.flatMap((f) => [f.path, f.thumb_path]).filter(Boolean)
  await supabase.storage.from(MATERIAL_BUCKET).remove(paths)
  await supabase.from('files').delete().in('id', files.map((f) => f.id))
}

/** Alles, was länger als 30 Tage im Papierkorb liegt, endgültig löschen */
export async function purgeOldTrash() {
  const limit = new Date(Date.now() - TRASH_DAYS * 86400000).toISOString()
  const { data } = await supabase.from('files').select('id, path, thumb_path').lt('deleted_at', limit)
  if (data?.length) await purgeFiles(data)
}
