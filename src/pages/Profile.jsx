import { useEffect, useState } from 'react'
import { supabase, save } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Avatar, Field, PageHeader } from '../components/ui'
import { Logout } from '../components/Icons'
import { translateError } from './Login'
import EmailSettings from '../components/EmailSettings'
import { disablePush } from '../lib/push'

export default function Profile() {
  const { me, user, userId, members, reloadMembers } = useAuth()
  const [name, setName] = useState(me?.name ?? '')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState(null)
  // Name nachtragen, sobald das Profil geladen ist (z.B. wenn die Seite direkt geöffnet wird)
  useEffect(() => { if (me?.name) setName((n) => n || me.name) }, [me?.name])

  async function saveName(e) {
    e.preventDefault()
    if (await save(supabase.from('profiles').update({ name: name.trim() }).eq('id', userId))) {
      await reloadMembers()
      setMsg('Name gespeichert.')
    }
  }

  async function savePassword(e) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return alert(translateError(error))
    setPassword('')
    setMsg('Passwort geändert.')
  }

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const standalone = window.matchMedia('(display-mode: standalone)').matches

  return (
    <div className="stack">
      <PageHeader title="Profil" />
      {msg && <div className="alert alert-ok">{msg}</div>}

      <section className="card">
        <div className="profile-head">
          <Avatar id={userId} name={me?.name} size={56} />
          <div>
            <strong>{me?.name}</strong>
            <div className="muted small">{user?.email}</div>
          </div>
        </div>
        <form onSubmit={saveName} className="form mt">
          <Field label="Anzeigename">
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <button className="btn">Name speichern</button>
        </form>
      </section>

      <EmailSettings />

      <section className="card">
        <h2 className="section-title">Passwort ändern</h2>
        <form onSubmit={savePassword} className="form">
          <Field label="Neues Passwort">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" />
          </Field>
          <button className="btn">Passwort ändern</button>
        </form>
      </section>

      <section className="card">
        <h2 className="section-title">Band ({members.length})</h2>
        <div className="member-list">
          {members.map((m) => (
            <div key={m.id} className="member">
              <Avatar id={m.id} name={m.name} size={28} /> {m.name}
            </div>
          ))}
        </div>
      </section>

      {!standalone && (
        <section className="card">
          <h2 className="section-title">Als App installieren</h2>
          <p className="muted small">
            {isIos
              ? 'Tippe in Safari unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“.'
              : 'Öffne das Browser-Menü (⋮) und wähle „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.'}
          </p>
        </section>
      )}

      <button className="btn btn-danger-ghost" onClick={async () => { await disablePush().catch(() => {}); supabase.auth.signOut() }}>
        <Logout width={18} height={18} /> Abmelden
      </button>
    </div>
  )
}
