// ---------- Labels ----------
export const TASK_STATUS = { open: 'Offen', in_progress: 'In Arbeit', done: 'Erledigt' }
export const EVENT_TYPES = { rehearsal: 'Probe', gig: 'Gig', deadline: 'Deadline', other: 'Sonstiges' }
export const SONG_STATUS = { idea: 'Idee', learning: 'In Arbeit', ready: 'Spielbereit' }
export const RSVP = { yes: 'Zusage', maybe: 'Vielleicht', no: 'Absage' }
/** Dringlichkeit einer Terminanfrage */
export const PRIORITY = {
  normal: { label: 'Normal', short: '', hint: '' },
  medium: { label: '⚠️⏰ Bald antworten', short: '⚠️⏰ Bald antworten', hint: 'Alle bekommen eine dringende Anfrage und nach 24 Std. eine Erinnerung.' },
  urgent: { label: '🚨 Sofort antworten', short: '🚨 Sofort antworten', hint: 'Alle bekommen sofort einen Push mit 🚨🚨🚨, auch in der Ruhezeit, und nach 2 Std. eine Erinnerung.' },
}
export const NOTE_CATEGORIES = ['Allgemein', 'Kontakte', 'Technik', 'Links', 'Sonstiges']

// ---------- Datum ----------
const pad = (n) => String(n).padStart(2, '0')

/** Lokaler Tages-Schlüssel YYYY-MM-DD */
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayKey = () => dayKey(new Date())

/** 'YYYY-MM-DD' als lokales Datum parsen (nicht UTC) */
export function parseDay(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

const fDate = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
const fDateYear = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const fTime = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })
const fMonth = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })
const fDow = new Intl.DateTimeFormat('de-DE', { weekday: 'short' })
const fMon = new Intl.DateTimeFormat('de-DE', { month: 'short' })
const fDateTime = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const asDate = (v) => (v instanceof Date ? v : typeof v === 'string' && v.length === 10 ? parseDay(v) : new Date(v))

export function fmtDate(v) {
  const d = asDate(v)
  return d.getFullYear() === new Date().getFullYear() ? fDate.format(d) : fDateYear.format(d)
}
export const fmtTime = (v) => fTime.format(asDate(v))
export const fmtMonth = (v) => fMonth.format(asDate(v))
export const fmtDow = (v) => fDow.format(asDate(v)).replace('.', '')
export const fmtMon = (v) => fMon.format(asDate(v)).replace('.', '')
export const fmtDateTime = (v) => fDateTime.format(asDate(v))

/** "vor 5 Min.", "gestern" … für Kommentare / Benachrichtigungen */
export function fmtAgo(v) {
  const diff = (Date.now() - new Date(v).getTime()) / 1000
  if (diff < 60) return 'gerade eben'
  if (diff < 3600) return `vor ${Math.floor(diff / 60)} Min.`
  if (diff < 86400) return `vor ${Math.floor(diff / 3600)} Std.`
  if (diff < 172800) return 'gestern'
  return fmtDate(v)
}

/** Fälligkeitsdatum lesbar + Zustand */
export function dueInfo(due) {
  const today = todayKey()
  const tomorrow = dayKey(new Date(Date.now() + 86400000))
  if (due < today) return { label: `Überfällig · ${fmtDate(due)}`, tone: 'danger' }
  if (due === today) return { label: 'Heute fällig', tone: 'warn' }
  if (due === tomorrow) return { label: 'Morgen fällig', tone: 'warn' }
  return { label: `Fällig ${fmtDate(due)}`, tone: '' }
}

/** Zeitspanne eines Termins als Text */
export function eventTime(e) {
  if (e.all_day) return 'ganztägig'
  return fmtTime(e.starts_at) + (e.ends_at ? ` – ${fmtTime(e.ends_at)}` : '') + ' Uhr'
}

// ---------- Dauer (Songs) ----------
export function fmtDuration(sec) {
  if (!sec && sec !== 0) return ''
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/** "3:45" oder "225" → Sekunden; leer → null; ungültig → NaN */
export function parseDuration(text) {
  const t = text.trim()
  if (!t) return null
  // Nur Ziffern: bis 2 Stellen = Minuten ("4" → 4:00), sonst die letzten zwei Ziffern
  // als Sekunden ("245" → 2:45, "1030" → 10:30), da die Handy-Zahlentastatur keinen Doppelpunkt hat
  if (/^\d{1,2}$/.test(t)) return Number(t) * 60
  if (/^\d{3,4}$/.test(t)) {
    const sec = Number(t.slice(-2))
    return sec < 60 ? Number(t.slice(0, -2)) * 60 + sec : NaN
  }
  const m = t.match(/^(\d+)[:.,]([0-5]\d)$/)
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
}

export function groupBy(list, keyFn) {
  const map = new Map()
  for (const item of list) {
    const k = keyFn(item)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(item)
  }
  return map
}
