import { useState } from 'react'
import { supabase, appUrl } from '../lib/supabase'
import { Field } from '../components/ui'
import Logo from '../components/Logo'

const ERRORS = [
  [/invalid login credentials/i, 'E-Mail oder Passwort ist falsch.'],
  [/email not confirmed/i, 'Bitte bestätige zuerst deine E-Mail-Adresse (Link in deinem Postfach).'],
  [/already registered|already been registered/i, 'Diese E-Mail-Adresse ist schon registriert. Melde dich an.'],
  [/password should be at least/i, 'Das Passwort muss mindestens 6 Zeichen lang sein.'],
  [/signups not allowed|signup is disabled/i, 'Neue Registrierungen sind deaktiviert. Frag in der Band nach.'],
  [/rate limit|too many/i, 'Zu viele Versuche. Bitte warte kurz und probier es dann noch mal.'],
]
export const translateError = (err) => ERRORS.find(([re]) => re.test(err.message))?.[1] ?? err.message

export default function Login() {
  const [mode, setMode] = useState('login') // login | register | forgot
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const switchTo = (m) => { setMode(m); setMsg(null) }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { name: name.trim() }, emailRedirectTo: appUrl() },
        })
        if (error) throw error
        if (!data.session) {
          setMsg({ type: 'ok', text: 'Fast geschafft! Wir haben dir eine E-Mail geschickt. Klick auf den Link darin, dann kannst du dich anmelden.' })
          setMode('login')
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl() + '?reset=1' })
        if (error) throw error
        setMsg({ type: 'ok', text: 'Falls es einen Account mit dieser Adresse gibt, ist jetzt ein Link zum Zurücksetzen unterwegs. Öffne ihn auf diesem Gerät.' })
      }
    } catch (err) {
      setMsg({ type: 'error', text: translateError(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo"><Logo variant="full" /><span>Orga</span></div>
        <p className="muted center">
          {mode === 'login' && 'Willkommen zurück! Melde dich an.'}
          {mode === 'register' && 'Leg deinen Account an.'}
          {mode === 'forgot' && 'Wir schicken dir einen Link zum Zurücksetzen.'}
        </p>

        {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

        <form onSubmit={submit} className="form">
          {mode === 'register' && (
            <Field label="Dein Name" hint="So sehen dich die anderen in der Band">
              <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="nickname" />
            </Field>
          )}
          <Field label="E-Mail">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </Field>
          {mode !== 'forgot' && (
            <Field label="Passwort" hint={mode === 'register' ? 'Mindestens 6 Zeichen' : undefined}>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
            </Field>
          )}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Einen Moment…' : { login: 'Anmelden', register: 'Registrieren', forgot: 'Link schicken' }[mode]}
          </button>
        </form>

        <div className="auth-links">
          {mode === 'login' && (
            <>
              <button className="link-btn" onClick={() => switchTo('register')}>Noch keinen Account? Registrieren</button>
              <button className="link-btn muted" onClick={() => switchTo('forgot')}>Passwort vergessen?</button>
            </>
          )}
          {mode !== 'login' && <button className="link-btn" onClick={() => switchTo('login')}>Zurück zur Anmeldung</button>}
        </div>
      </div>
    </div>
  )
}
