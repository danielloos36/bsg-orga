import { supabase, unwrap } from './supabase'
import { useQuery } from './hooks'

/** Farben für Themen (Klassen .topic-<farbe> in styles.css) */
export const TOPIC_COLORS = {
  bordeaux: 'Bordeaux',
  rosa: 'Rosa',
  blau: 'Blau',
  gruen: 'Grün',
  gelb: 'Gelb',
  grau: 'Grau',
}

export const sortTopics = (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'de')

/** Alle Themen, sortiert. data ist null, solange sie laden. */
export function useTopics() {
  return useQuery(async () => unwrap(await supabase.from('topics').select('*')).sort(sortTopics))
}

/** Themen-IDs einer Aufgabe (aus task_topics(topic_id)) */
export const topicIdsOf = (task) => (task?.task_topics ?? []).map((x) => x.topic_id)

/** Speichert die Themen einer Aufgabe (fügt neue hinzu, entfernt abgewählte). */
export async function saveTaskTopics(taskId, before, after) {
  const add = after.filter((id) => !before.includes(id))
  const remove = before.filter((id) => !after.includes(id))
  if (add.length) {
    const { error } = await supabase.from('task_topics').insert(add.map((topic_id) => ({ task_id: taskId, topic_id })))
    if (error) throw error
  }
  if (remove.length) {
    const { error } = await supabase.from('task_topics').delete().eq('task_id', taskId).in('topic_id', remove)
    if (error) throw error
  }
}
