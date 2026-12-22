import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useRefetchOnFocus } from '../lib/hooks'
import { fmtAgo } from '../lib/format'
import { Avatar } from './ui'
import { Bell } from './Icons'

export default function NotificationBell() {
  const { userId, memberName } = useAuth()
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('notifications').select('*')
      .order('created_at', { ascending: false }).limit(40)
    if (data) setItems(data)
  }, [])

  useEffect(() => {
    const channel = supabase
      .channel('notifications-' + userId)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => setItems((prev) => [payload.new, ...prev.filter((n) => n.id !== payload.new.id)]))
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [userId, load])
  useRefetchOnFocus(load)
  // Zusätzlich bei jedem Seitenwechsel neu laden, falls die Live-Verbindung
  // (z.B. nach Standby am Handy) abgerissen ist
  useEffect(() => { load() }, [pathname, load])

  const unread = items.filter((n) => !n.read).length

  // Zähler auf dem App-Icon (wenn installiert und vom Gerät unterstützt)
  useEffect(() => {
    if ('setAppBadge' in navigator) {
      (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(() => {})
    }
  }, [unread])

  async function openItem(n) {
    setOpen(false)
    if (!n.read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)))
      await supabase.from('notifications').update({ read: true }).eq('id', n.id)
    }
    if (n.link) navigate(n.link)
  }

  async function markAll() {
    setItems((prev) => prev.map((x) => ({ ...x, read: true })))
    await supabase.from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false)
  }

  return (
    <div className="bell">
      <button className="icon-btn" onClick={() => { if (!open) load(); setOpen((o) => !o) }} aria-label={`Benachrichtigungen (${unread} neu)`}>
        <Bell />
        {unread > 0 && <span className="bell-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <>
          <div className="bell-backdrop" onClick={() => setOpen(false)} />
          <div className="bell-panel">
            <div className="bell-head">
              <strong>Benachrichtigungen</strong>
              {unread > 0 && <button className="link-btn" onClick={markAll}>Alle gelesen</button>}
            </div>
            <div className="bell-list">
              {items.length === 0 && <p className="muted bell-empty">Noch nichts Neues.</p>}
              {items.map((n) => (
                <button key={n.id} className={'bell-item' + (n.read ? '' : ' unread') + (['nudge', 'event_urgent', 'event_medium'].includes(n.type) ? ' ' + n.type : '')} onClick={() => openItem(n)}>
                  <Avatar id={n.actor_id} name={memberName(n.actor_id)} size={30} />
                  <span>
                    <span className="bell-text">{{ event_urgent: '🚨 ', event_medium: '⚠️⏰ ' }[n.type]}<strong>{n.actor_id ? memberName(n.actor_id) : 'Jemand'}</strong> {n.message}</span>
                    <span className="bell-time">{fmtAgo(n.created_at)}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
