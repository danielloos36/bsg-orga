import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = Boolean(url && key)

export const supabase = isConfigured
  ? createClient(url, key, { auth: { flowType: 'pkce' } })
  : null

/** Basis-URL der App, z.B. https://name.github.io/bsg-orga/ */
export const appUrl = () => window.location.origin + import.meta.env.BASE_URL

/** Wirft den Fehler einer Supabase-Antwort, sonst gibt es die Daten zurück. */
export function unwrap({ data, error }) {
  if (error) throw error
  return data
}

/**
 * Für Änderungen: zeigt bei Fehlern eine Meldung und gibt false zurück,
 * sonst die Daten (oder true).
 */
export async function save(query) {
  const { data, error } = await query
  if (error) {
    alert('Das hat leider nicht geklappt:\n' + error.message)
    return false
  }
  return data ?? true
}
