import { supabase } from './supabase'

/** Kann dieser Browser überhaupt Push? */
export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

/** Auf dem iPhone geht Push nur, wenn die App auf dem Home-Bildschirm installiert ist */
export const needsHomeScreen = () => isIos() && !isStandalone()

function deviceName() {
  const ua = navigator.userAgent
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Gerät'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari' : ''
  return [os, browser, isStandalone() ? '(App)' : ''].filter(Boolean).join(' ')
}

async function registration() {
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error(
    'Der Service Worker läuft nicht. Lade die Seite einmal neu (in der lokalen Entwicklung gibt es keinen).')), 8000))
  return Promise.race([navigator.serviceWorker.ready, timeout])
}

function keyToBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function publicKey() {
  const { data } = await supabase.rpc('push_public_key')
  if (data) return data
  // Noch nie eingerichtet: die Supabase-Funktion legt die Schlüssel beim ersten Aufruf an
  const { data: res, error } = await supabase.functions.invoke('send-push', { body: { action: 'init' } })
  if (res?.public_key) return res.public_key

  // Möglichst genau sagen, woran es hängt
  let detail = error?.message ?? 'keine Antwort'
  const response = error?.context
  if (response && typeof response.status === 'number') {
    const text = await response.text().catch(() => '')
    let msg = text
    try { msg = JSON.parse(text).error ?? JSON.parse(text).message ?? text } catch { /* Text lassen */ }
    detail = `${response.status}: ${String(msg).slice(0, 200)}`
    if (response.status === 404) detail += ' – Funktion „send-push“ nicht gefunden (Name prüfen, deployed?)'
    if (response.status === 401) detail += ' – bei der Funktion „Verify JWT“ ausschalten'
  }
  throw new Error(`Push ist noch nicht fertig eingerichtet (${detail}).`)
}

/** Aktuelle Anmeldung dieses Geräts (oder null) */
export async function currentSubscription() {
  if (!pushSupported()) return null
  try {
    const reg = await registration()
    return await reg.pushManager.getSubscription()
  } catch {
    return null
  }
}

async function store(sub) {
  const j = sub.toJSON()
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_device: deviceName(),
  })
  if (error) throw error
}

/** Push auf diesem Gerät einschalten */
export async function enablePush() {
  if (!pushSupported()) throw new Error('Dieser Browser kann leider keine Push-Benachrichtigungen.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error('Benachrichtigungen sind für BSG Orga blockiert. Erlaube sie in den Einstellungen des Handys bzw. Browsers und versuch es dann nochmal.')
  }
  const [reg, key] = await Promise.all([registration(), publicKey()])
  let sub = await reg.pushManager.getSubscription()
  // Gehört die alte Anmeldung zu einem anderen Schlüssel, neu anmelden
  if (sub && sub.options?.applicationServerKey) {
    const old = new Uint8Array(sub.options.applicationServerKey)
    const now = keyToBytes(key)
    if (old.length !== now.length || old.some((b, i) => b !== now[i])) {
      await sub.unsubscribe()
      sub = null
    }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) })
  await store(sub)
  return sub
}

/** Push auf diesem Gerät ausschalten */
export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
  await sub.unsubscribe().catch(() => {})
}

/** Anmeldung dieses Geräts erneut speichern (z.B. nach Wechsel des Logins auf demselben Gerät) */
export async function refreshPush() {
  if (!pushSupported() || Notification.permission !== 'granted') return
  const sub = await currentSubscription()
  if (sub) await store(sub).catch(() => {})
}
