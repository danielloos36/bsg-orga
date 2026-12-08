import { supabase, unwrap } from './supabase'
import { useQuery } from './hooks'

export const PROJECT_STATUS = { active: 'Läuft', done: 'Abgeschlossen' }

/** Alle Projekte (für Auswahlfelder und Etiketten), aktive zuerst, dann nach Name */
export function useProjects() {
  return useQuery(async () => unwrap(await supabase.from('projects').select('id, name, color, status'))
    .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name, 'de') : a.status === 'active' ? -1 : 1)))
}

/** Fortschritt aus einer Aufgabenliste */
export function progressOf(tasks = []) {
  const total = tasks.length
  const done = tasks.filter((t) => t.status === 'done').length
  return { total, done, open: total - done, pct: total ? Math.round((done / total) * 100) : 0 }
}
