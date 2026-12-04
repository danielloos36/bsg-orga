import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Field } from '../components/ui'
import Logo from '../components/Logo'
import { translateError } from './Login'

export default function ResetPassword() {
  const { endRecovery } = useAuth()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (password !== repeat) return setError('Die Passwörter stimmen nicht überein.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(translateError(error))
    endRecovery()
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo"><Logo variant="full" /><span>Orga</span></div>
        <p className="muted center">Wähle ein neues Passwort.</p>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={submit} className="form">
          <Field label="Neues Passwort">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" autoFocus />
          </Field>
          <Field label="Wiederholen">
            <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required minLength={6} autoComplete="new-password" />
          </Field>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Speichert…' : 'Passwort speichern'}</button>
        </form>
        <div className="auth-links">
          <button className="link-btn muted" onClick={endRecovery}>Überspringen</button>
        </div>
      </div>
    </div>
  )
}
