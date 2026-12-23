import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { currentSubscription, disablePush, enablePush, needsHomeScreen, pushSupported } from '../lib/push'

const TYPES = [
  ['event_urgent', '🚨🚨🚨 Ganz dringende Terminanfrage', 'sofort zu- oder absagen – kommt auch in der Ruhezeit'],
  ['event_medium', '⚠️⏰ Dringende Terminanfrage', 'bitte bald zu- oder absagen'],
  ['mention', 'Jemand erwähnt mich', '@Name in Kommentaren und Diskussionen'],
  ['task_assigned', 'Mir wird eine Aufgabe zugeteilt', ''],
  ['nudge', 'Jemand stupst mich an 👋', 'gezielte Erinnerung an eine Aufgabe oder einen Termin'],
  ['comment', 'Kommentare', 'bei meinen Aufgaben und Terminen, an denen ich mitdiskutiere'],
  ['task_done', 'Meine Aufgabe wurde erledigt', 'wenn jemand eine Aufgabe abhakt, die ich angelegt habe'],
  ['event_created', 'Neuer Termin', 'ohne Dringlichkeit'],
]
const MODES = [['instant', 'Sofort'], ['digest', 'Tagesüberblick'], ['off', 'Keine Mail']]
const PUSH_DEFAULT_OFF = ['comment', 'task_done']
const pushOn = (prefs, key) => (prefs.push_modes?.[key] ?? (PUSH_DEFAULT_OFF.includes(key) ? 'off' : 'on')) === 'on'
const HOURS = Array.from({ length: 24 }, (_, h) => h)
const hh = (h) => String(h).padStart(2, '0') + ':00'

/** Wartet auf das Ergebnis eines Tests (Mail oder Push), den die Datenbank über pg_net abgeschickt hat */
async function pollResult(rpc) {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 2000))
    const { data: res } = await supabase.rpc(rpc)
    if (res && !res.pending) return res
  }
  return null
}

/** Profil-Bereich „Benachrichtigungen“: E-Mail und Push, wofür und wann */
export default function EmailSettings() {
  const { userId, user } = useAuth()
  const [prefs, setPrefs] = useState(null)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [test, setTest] = useState(null) // { type, text }

  useEffect(() => {
    (async () => {
      let { data, error } = await supabase.from('email_prefs').select('*').eq('user_id', userId).maybeSingle()
      if (!error && !data) ({ data, error } = await supabase.from('email_prefs').insert({ user_id: userId }).select().single())
      if (error) setError(error)
      else setPrefs(data)
    })()
  }, [userId])

  async function update(changes) {
    const next = { ...prefs, ...changes }
    setPrefs(next)
    setSaved(false)
    const { error } = await supabase.from('email_prefs')
      .update({ ...changes, updated_at: new Date().toISOString() }).eq('user_id', userId)
    if (error) return alert('Das hat leider nicht geklappt:\n' + error.message)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  async function sendTest() {
    setTest({ type: 'info', text: 'Wird verschickt…' })
    const { data: addr, error } = await supabase.rpc('send_test_email')
    if (error) return setTest({ type: 'error', text: error.message })
    setTest({ type: 'info', text: `Test-Mail an ${addr} ist unterwegs…` })
    const res = await pollResult('test_email_result')
    if (!res) return setTest({ type: 'info', text: `Test-Mail an ${addr} wurde abgeschickt. Schau gleich in dein Postfach.` })
    if (res.status >= 200 && res.status < 300) {
      return setTest({ type: 'ok', text: `Verschickt an ${addr}. Schau in dein Postfach (notfalls im Spam-Ordner).` })
    }
    setTest({ type: 'error', text: `Der Mail-Dienst meldet einen Fehler (${res.status ?? res.error}): ${res.content ?? res.error ?? ''}` })
  }

  function onlyUrgent() {
    if (!confirm('Nur noch ganz dringende Terminanfragen (🚨🚨🚨) per Push bekommen und sonst gar keine Benachrichtigungen – keine Mails, keine anderen Pushes?\n\nIn der App (Glocke) siehst du weiterhin alles.')) return
    update({
      email_enabled: false,
      push_modes: Object.fromEntries(TYPES.map(([key]) => [key, key === 'event_urgent' ? 'on' : 'off'])),
    })
  }

  if (error) {
    return (
      <section className="card">
        <h2 className="section-title">Benachrichtigungen</h2>
        <p className="muted small">Benachrichtigungen sind noch nicht eingerichtet ({error.message}).</p>
      </section>
    )
  }
  if (!prefs) return null
  const hasPush = 'push_modes' in prefs

  return (
    <section className="card email-settings">
      <div className="section-head">
        <h2 className="section-title">Benachrichtigungen</h2>
        {saved && <span className="small saved-hint">Gespeichert ✓</span>}
      </div>

      {hasPush
        ? <PushDevice userId={userId} />
        : <p className="muted small">Push-Benachrichtigungen sind noch nicht eingerichtet (supabase/update-6-push-dringend.sql fehlt).</p>}

      <label className="switch-row">
        <span>
          <strong>E-Mails erhalten</strong>
          <span className="muted small">an {user?.email}</span>
        </span>
        <input type="checkbox" className="switch" checked={prefs.email_enabled} onChange={(e) => update({ email_enabled: e.target.checked })} />
      </label>

      <h3 className="sub-title">Wofür?</h3>
      <div className="pref-list">
        <div className="pref-row pref-grid pref-head muted small">
          <span>Art</span>
          <span>E-Mail</span>
          {hasPush && <span>Push</span>}
        </div>
        {TYPES.map(([key, label, hint]) => (
          <div key={key} className={'pref-row pref-grid' + (key === 'event_urgent' ? ' pref-urgent' : '')}>
            <span className="pref-label">
              {label}
              {hint && <span className="muted small">{hint}</span>}
            </span>
            <label className="pref-ctl">
              <span className="pref-ctl-name">E-Mail</span>
              <select value={prefs.email_enabled ? prefs.modes[key] ?? 'instant' : 'off'} aria-label={`${label}: E-Mail`}
                disabled={!prefs.email_enabled}
                onChange={(e) => update({ modes: { ...prefs.modes, [key]: e.target.value } })}>
                {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            {hasPush && (
              <label className="pref-ctl pref-ctl-push">
                <span className="pref-ctl-name">Push</span>
                <input type="checkbox" className="switch" aria-label={`${label}: Push`} checked={pushOn(prefs, key)}
                  onChange={(e) => update({ push_modes: { ...prefs.push_modes, [key]: e.target.checked ? 'on' : 'off' } })} />
              </label>
            )}
          </div>
        ))}
      </div>
      {hasPush && (
        <button className="btn btn-small only-urgent" onClick={onlyUrgent}>
          🚨 Nur ganz dringende Terminanfragen per Push, sonst nichts
        </button>
      )}

      <h3 className="sub-title">Wann?</h3>
      <div className="pref-list">
        {prefs.email_enabled && (
          <div className="pref-row">
            <span className="pref-label">Tagesüberblick um<span className="muted small">sammelt alles, was auf „Tagesüberblick“ steht, in einer Mail</span></span>
            <select value={prefs.digest_hour} aria-label="Tagesüberblick um" onChange={(e) => update({ digest_hour: Number(e.target.value) })}>
              {HOURS.map((h) => <option key={h} value={h}>{hh(h)} Uhr</option>)}
            </select>
          </div>
        )}
        <label className="switch-row">
          <span><strong>Ruhezeit</strong><span className="muted small">Sofort-Mails und Pushes warten bis zum Ende der Ruhezeit. Ganz dringende Terminanfragen 🚨 kommen trotzdem.</span></span>
          <input type="checkbox" className="switch" checked={prefs.quiet_enabled} onChange={(e) => update({ quiet_enabled: e.target.checked })} />
        </label>
        {prefs.quiet_enabled && (
          <div className="pref-row quiet-row">
            <span className="pref-label">Ruhe von</span>
            <span className="quiet-selects">
              <select value={prefs.quiet_start} aria-label="Ruhezeit von" onChange={(e) => update({ quiet_start: Number(e.target.value) })}>
                {HOURS.map((h) => <option key={h} value={h}>{hh(h)}</option>)}
              </select>
              <span className="muted">bis</span>
              <select value={prefs.quiet_end} aria-label="Ruhezeit bis" onChange={(e) => update({ quiet_end: Number(e.target.value) })}>
                {HOURS.map((h) => <option key={h} value={h}>{hh(h)}</option>)}
              </select>
            </span>
          </div>
        )}
        {prefs.email_enabled && (
          <label className="switch-row">
            <span><strong>Nur Mails für Ungelesenes</strong><span className="muted small">Keine Mail, wenn ich es schon in der App gelesen habe (Sofort-Mails kommen dann nach ca. 5–10 Minuten)</span></span>
            <input type="checkbox" className="switch" checked={prefs.only_unread} onChange={(e) => update({ only_unread: e.target.checked })} />
          </label>
        )}
      </div>

      {prefs.email_enabled && (
        <div className="test-mail">
          <button className="btn btn-small" onClick={sendTest}>Test-Mail schicken</button>
          {test && <span className={'small test-' + test.type}>{test.text}</span>}
        </div>
      )}
    </section>
  )
}

/** Push auf diesem Gerät an-/ausschalten, andere Geräte anzeigen, Test-Push */
function PushDevice({ userId }) {
  const [here, setHere] = useState(null) // Endpoint dieses Geräts oder ''
  const [devices, setDevices] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { type, text }

  const load = useCallback(async () => {
    const [sub, { data }] = await Promise.all([
      currentSubscription(),
      supabase.from('push_subscriptions').select('endpoint, device, created_at').eq('user_id', userId).order('created_at'),
    ])
    const mine = data ?? []
    // Nur als „an“ zeigen, wenn die Anmeldung auch in der Datenbank liegt
    setHere(sub && mine.some((d) => d.endpoint === sub.endpoint) ? sub.endpoint : '')
    setDevices(mine)
  }, [userId])
  useEffect(() => { load() }, [load])

  async function toggle(on) {
    setBusy(true)
    setMsg(null)
    try {
      if (on) {
        await enablePush()
        setMsg({ type: 'ok', text: 'Push ist auf diesem Gerät aktiv. Probier gleich den Test aus.' })
      } else {
        await disablePush()
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message })
    }
    await load()
    setBusy(false)
  }

  async function sendTest(level) {
    setMsg({ type: 'info', text: 'Wird verschickt…' })
    const { error } = await supabase.rpc('send_test_push', { p_level: level })
    if (error) return setMsg({ type: 'error', text: error.message })
    const res = await pollResult('test_push_result')
    if (!res) return setMsg({ type: 'info', text: 'Test-Push ist unterwegs.' })
    let body = {}
    try { body = JSON.parse(res.content ?? '{}') } catch { /* egal */ }
    if (res.status >= 200 && res.status < 300 && body.sent > 0) {
      return setMsg({ type: 'ok', text: `Verschickt an ${body.sent} Gerät${body.sent === 1 ? '' : 'e'}.` })
    }
    if (res.status >= 200 && res.status < 300) {
      await load()
      return setMsg({ type: 'error', text: 'Kein Gerät war erreichbar. Schalte Push auf diesem Gerät aus und wieder an.' })
    }
    setMsg({ type: 'error', text: `Fehler beim Verschicken (${res.status ?? res.error}): ${body.error ?? res.content ?? res.error ?? ''}` })
  }

  const others = devices.filter((d) => d.endpoint !== here)
  const blocked = pushSupported() && Notification.permission === 'denied'

  return (
    <div className="push-box">
      {!pushSupported() || needsHomeScreen() ? (
        <div className="push-hint small">
          <strong>Push aufs Handy</strong>
          {needsHomeScreen()
            ? <span>Auf dem iPhone geht Push nur mit der installierten App: in Safari auf <b>Teilen → Zum Home-Bildschirm</b> tippen, BSG Orga dann vom Home-Bildschirm öffnen und hier Push einschalten (ab iOS 16.4).</span>
            : <span>Dieser Browser kann leider keine Push-Benachrichtigungen. Auf dem Handy klappt es in Chrome (Android) oder in der installierten App (iPhone).</span>}
        </div>
      ) : (
        <label className="switch-row">
          <span>
            <strong>Push auf diesem Gerät</strong>
            <span className="muted small">
              {blocked ? 'In den Einstellungen des Handys/Browsers blockiert – dort für BSG Orga erlauben.' : 'Benachrichtigungen direkt aufs Handy'}
            </span>
          </span>
          <input type="checkbox" className="switch" checked={!!here} disabled={busy || here === null}
            onChange={(e) => toggle(e.target.checked)} />
        </label>
      )}

      {others.length > 0 && (
        <p className="muted small push-devices">
          {here ? 'Außerdem aktiv auf: ' : 'Aktiv auf: '}{others.map((d) => d.device || 'Gerät').join(', ')}
        </p>
      )}

      {devices.length > 0 && (
        <div className="test-mail">
          <button className="btn btn-small" onClick={() => sendTest('normal')}>Test-Push</button>
          <button className="btn btn-small" onClick={() => sendTest('medium')}>⚠️⏰ Test</button>
          <button className="btn btn-small" onClick={() => sendTest('urgent')}>🚨 Test</button>
        </div>
      )}
      {msg && <span className={'small test-' + msg.type}>{msg.text}</span>}
    </div>
  )
}
