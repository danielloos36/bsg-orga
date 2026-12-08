import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

const TYPES = [
  ['mention', 'Jemand erwähnt mich', '@Name in Kommentaren und Diskussionen'],
  ['task_assigned', 'Mir wird eine Aufgabe zugeteilt', ''],
  ['nudge', 'Jemand stupst mich an 👋', 'gezielte Erinnerung an eine Aufgabe oder einen Termin'],
  ['comment', 'Kommentare', 'bei meinen Aufgaben und Terminen, an denen ich mitdiskutiere'],
  ['task_done', 'Meine Aufgabe wurde erledigt', 'wenn jemand eine Aufgabe abhakt, die ich angelegt habe'],
  ['event_created', 'Neuer Termin', ''],
]
const MODES = [['instant', 'Sofort'], ['digest', 'Tagesüberblick'], ['off', 'Nur in der App']]
const HOURS = Array.from({ length: 24 }, (_, h) => h)
const hh = (h) => String(h).padStart(2, '0') + ':00'

/** Profil-Bereich „Benachrichtigungen“: ob, wann und wie es E-Mails gibt */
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
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 2000))
      const { data: res } = await supabase.rpc('test_email_result')
      if (!res || res.pending) continue
      if (res.status >= 200 && res.status < 300) {
        return setTest({ type: 'ok', text: `Verschickt an ${addr}. Schau in dein Postfach (notfalls im Spam-Ordner).` })
      }
      return setTest({ type: 'error', text: `Der Mail-Dienst meldet einen Fehler (${res.status ?? res.error}): ${res.content ?? res.error ?? ''}` })
    }
    setTest({ type: 'info', text: `Test-Mail an ${addr} wurde abgeschickt. Schau gleich in dein Postfach.` })
  }

  if (error) {
    return (
      <section className="card">
        <h2 className="section-title">Benachrichtigungen</h2>
        <p className="muted small">E-Mail-Benachrichtigungen sind noch nicht eingerichtet ({error.message}).</p>
      </section>
    )
  }
  if (!prefs) return null

  return (
    <section className="card email-settings">
      <div className="section-head">
        <h2 className="section-title">Benachrichtigungen</h2>
        {saved && <span className="small saved-hint">Gespeichert ✓</span>}
      </div>

      <label className="switch-row">
        <span>
          <strong>E-Mails erhalten</strong>
          <span className="muted small">an {user?.email}</span>
        </span>
        <input type="checkbox" className="switch" checked={prefs.email_enabled} onChange={(e) => update({ email_enabled: e.target.checked })} />
      </label>

      {prefs.email_enabled && (
        <>
          <h3 className="sub-title">Wofür?</h3>
          <div className="pref-list">
            {TYPES.map(([key, label, hint]) => (
              <div key={key} className="pref-row">
                <span className="pref-label">
                  {label}
                  {hint && <span className="muted small">{hint}</span>}
                </span>
                <select value={prefs.modes[key] ?? 'instant'} aria-label={label}
                  onChange={(e) => update({ modes: { ...prefs.modes, [key]: e.target.value } })}>
                  {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            ))}
          </div>

          <h3 className="sub-title">Wann?</h3>
          <div className="pref-list">
            <div className="pref-row">
              <span className="pref-label">Tagesüberblick um<span className="muted small">sammelt alles, was auf „Tagesüberblick“ steht, in einer Mail</span></span>
              <select value={prefs.digest_hour} aria-label="Tagesüberblick um" onChange={(e) => update({ digest_hour: Number(e.target.value) })}>
                {HOURS.map((h) => <option key={h} value={h}>{hh(h)} Uhr</option>)}
              </select>
            </div>
            <label className="switch-row">
              <span><strong>Ruhezeit</strong><span className="muted small">Sofort-Mails warten bis zum Ende der Ruhezeit</span></span>
              <input type="checkbox" className="switch" checked={prefs.quiet_enabled} onChange={(e) => update({ quiet_enabled: e.target.checked })} />
            </label>
            {prefs.quiet_enabled && (
              <div className="pref-row quiet-row">
                <span className="pref-label">Keine Mails von</span>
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
            <label className="switch-row">
              <span><strong>Nur was ich noch nicht gesehen habe</strong><span className="muted small">Keine Mail, wenn ich es schon in der App gelesen habe (Sofort-Mails kommen dann nach ca. 5–10 Minuten)</span></span>
              <input type="checkbox" className="switch" checked={prefs.only_unread} onChange={(e) => update({ only_unread: e.target.checked })} />
            </label>
          </div>

          <div className="test-mail">
            <button className="btn btn-small" onClick={sendTest}>Test-Mail schicken</button>
            {test && <span className={'small test-' + test.type}>{test.text}</span>}
          </div>
        </>
      )}
    </section>
  )
}
