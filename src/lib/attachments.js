import { supabase } from './supabase'

export const BUCKET = 'attachments'
export const MAX_SIZE = 50 * 1024 * 1024
export const ACCEPT = 'image/*,application/pdf'

/** Spalte in der Tabelle attachments je nach Art des Eintrags */
export const PARENT_COLUMN = { task: 'task_id', note: 'note_id', event: 'event_id' }

export const isImage = (a) => a.mime_type.startsWith('image/')

export function fmtSize(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB'
}

/**
 * Verkleinert Fotos auf max. 2000 px Kantenlänge (JPEG, ca. 300–500 KB).
 * PDFs, GIFs, SVGs und Bilder, die der Browser nicht lesen kann (z.B. HEIC
 * am Computer), bleiben unverändert.
 */
export async function compressImage(file, maxEdge = 2000, quality = 0.82) {
  if (!file.type.startsWith('image/') || /gif|svg/.test(file.type)) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')
    // JPEG kennt keine Transparenz: weißer statt schwarzer Hintergrund (z.B. bei Logos)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close?.()
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality))
    if (!blob || blob.size >= file.size) return file
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg'
    return new File([blob], name, { type: 'image/jpeg' })
  } catch {
    return file
  }
}

const safeName = (name) =>
  name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80) || 'datei'

/** Lädt eine Datei hoch und legt den Eintrag in attachments an. Wirft bei Fehlern. */
export async function uploadAttachment(kind, parentId, original) {
  const file = await compressImage(original)
  if (file.size > MAX_SIZE) throw new Error(`„${original.name}“ ist größer als 50 MB.`)
  const path = `${kind}/${parentId}/${crypto.randomUUID()}-${safeName(file.name)}`
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream' })
  if (up.error) throw up.error
  const { error } = await supabase.from('attachments').insert({
    [PARENT_COLUMN[kind]]: parentId,
    path,
    name: original.name,
    mime_type: file.type,
    size: file.size,
  })
  if (error) {
    await supabase.storage.from(BUCKET).remove([path])
    throw error
  }
}

/** Löscht alle Dateien eines Eintrags aus dem Speicher (vor dem Löschen des Eintrags aufrufen). */
export async function removeFilesOf(kind, parentId) {
  const { data } = await supabase.from('attachments').select('path').eq(PARENT_COLUMN[kind], parentId)
  if (data?.length) await supabase.storage.from(BUCKET).remove(data.map((a) => a.path))
}

/** Zeitlich begrenzte Links zum Anzeigen der Dateien (die Dateien selbst sind privat). */
export async function signedUrls(paths) {
  if (!paths.length) return {}
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60)
  if (error) throw error
  return Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]))
}
