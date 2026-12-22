import { useEffect } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { Avatar } from './ui'
import NotificationBell from './NotificationBell'
import Logo from './Logo'
import BandLinks from './BandLinks'
import * as Icon from './Icons'
import { refreshPush } from '../lib/push'

const NAV = [
  { to: '/', label: 'Start', icon: Icon.Home, match: (p) => p === '/' },
  { to: '/aufgaben', label: 'Aufgaben', icon: Icon.Tasks, match: (p) => p.startsWith('/aufgaben') },
  { to: '/projekte', label: 'Projekte', icon: Icon.Project, match: (p) => p.startsWith('/projekte') },
  { to: '/termine', label: 'Termine', icon: Icon.Calendar, match: (p) => p.startsWith('/termine') },
  { to: '/songs', label: 'Songs', icon: Icon.Music, match: (p) => p.startsWith('/songs') || p.startsWith('/setlists') },
  { to: '/material', label: 'Material', icon: Icon.Folder, match: (p) => p.startsWith('/material') },
  { to: '/notizen', label: 'Notizen', icon: Icon.Note, match: (p) => p.startsWith('/notizen') },
]

export default function Layout({ children }) {
  const { me, userId } = useAuth()
  const { pathname } = useLocation()

  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  // Push-Anmeldung dieses Geräts dem eingeloggten Mitglied zuordnen
  useEffect(() => { if (userId) refreshPush() }, [userId])

  const links = NAV.map(({ to, label, icon: I, match }) => (
    <NavLink key={to} to={to} className={() => 'nav-link' + (match(pathname) ? ' active' : '')}>
      <I />
      <span>{label}</span>
    </NavLink>
  ))

  return (
    <div className="app">
      <aside className="sidebar">
        <Link to="/" className="logo" aria-label="Start"><Logo /><span>orga</span></Link>
        <nav>{links}</nav>
        <BandLinks />
        <Link to="/profil" className={'nav-link sidebar-profile' + (pathname === '/profil' ? ' active' : '')}>
          <Avatar id={userId} name={me?.name} size={26} />
          <span>{me?.name ?? 'Profil'}</span>
        </Link>
      </aside>

      <div className="main">
        <header className="topbar">
          <Link to="/" className="logo" aria-label="Start"><Logo /><span>orga</span></Link>
          <div className="topbar-actions">
            <BandLinks variant="menu" />
            <NotificationBell />
            <Link to="/profil" className="topbar-avatar" aria-label="Profil">
              <Avatar id={userId} name={me?.name} size={32} />
            </Link>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>

      <nav className="bottomnav">{links}</nav>
    </div>
  )
}
