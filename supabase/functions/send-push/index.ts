// BSG Orga – Supabase-Funktion „send-push“
// Verschickt Push-Benachrichtigungen an alle Geräte eines Mitglieds.
// Wird von der Datenbank aufgerufen (mit geheimem Schlüssel aus dem Vault)
// und einmalig von der App, um die Push-Schlüssel anzulegen ({ action: 'init' }).
//
// Anlegen: Supabase → Edge Functions → Deploy a new function → Via Editor,
// Name „send-push“, diesen Code einfügen, „Verify JWT“ ausschalten (siehe README).

import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
// Neuer geheimer Schlüssel (sb_secret_…), sonst der alte service_role-Schlüssel
function adminKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
    const key = keys.default ?? Object.values(keys)[0]
    if (typeof key === 'string' && key) return key
  } catch { /* alter Weg */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
}
const admin = createClient(SUPABASE_URL, adminKey(), {
  auth: { persistSession: false },
})

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Config = { public_key: string | null; private_key: string | null; subject: string | null; secret: string | null }

async function loadConfig(): Promise<Config> {
  const { data, error } = await admin.rpc('push_config')
  if (error) throw new Error('push_config: ' + error.message + ' (wurde update-6-push-dringend.sql ausgeführt?)')
  return data as Config
}

/** Beim ersten Aufruf Schlüsselpaar erzeugen und in der Datenbank ablegen */
async function ensureKeys(cfg: Config): Promise<Config> {
  const url = `${SUPABASE_URL}/functions/v1/send-push`
  if (cfg.public_key && cfg.private_key) {
    await admin.rpc('push_save_keys', { p_public: cfg.public_key, p_private: cfg.private_key, p_url: url })
    return cfg
  }
  const keys = webpush.generateVAPIDKeys()
  const { error } = await admin.rpc('push_save_keys', { p_public: keys.publicKey, p_private: keys.privateKey, p_url: url })
  if (error) throw new Error('push_save_keys: ' + error.message)
  return await loadConfig()
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json().catch(() => ({}))
    let cfg = await loadConfig()

    // Aus der App: öffentlichen Schlüssel holen (und beim ersten Mal alles einrichten)
    if (body.action === 'init') {
      cfg = await ensureKeys(cfg)
      return json({ public_key: cfg.public_key })
    }

    // Aus der Datenbank: Push verschicken
    if (!cfg.secret || body.secret !== cfg.secret) return json({ error: 'forbidden' }, 403)
    if (!cfg.public_key || !cfg.private_key) return json({ error: 'Noch keine Push-Schlüssel angelegt' }, 500)
    webpush.setVapidDetails(cfg.subject || 'mailto:orga@babashrimpgang.de', cfg.public_key, cfg.private_key)

    const { data: subs, error } = await admin
      .from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', body.user_id)
    if (error) throw new Error(error.message)

    const payload = body.payload ?? {}
    const level = payload.level ?? 'normal'
    const message = JSON.stringify(payload)
    const options = {
      TTL: level === 'urgent' ? 12 * 3600 : 24 * 3600,
      urgency: (level === 'normal' ? 'normal' : 'high') as 'normal' | 'high',
    }

    let sent = 0
    const failed: { status?: number; message: string }[] = []
    const gone: string[] = []
    const used: string[] = []
    await Promise.all((subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, options)
        sent++
        used.push(s.id)
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) gone.push(s.id) // Gerät abgemeldet oder App gelöscht
        else failed.push({ status, message: String((e as Error).message ?? e).slice(0, 200) })
      }
    }))

    if (gone.length) await admin.from('push_subscriptions').delete().in('id', gone)
    if (used.length) await admin.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).in('id', used)

    return json({ sent, removed: gone.length, failed }, failed.length && !sent ? 502 : 200)
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500)
  }
})
