import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { isConfigured } from './lib/supabase'
import { AuthProvider, useAuth } from './lib/auth'
import Layout from './components/Layout'
import Logo from './components/Logo'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Tasks from './pages/Tasks'
import TaskDetail from './pages/TaskDetail'
import Events from './pages/Events'
import EventDetail from './pages/EventDetail'
import Songs from './pages/Songs'
import SetlistDetail from './pages/SetlistDetail'
import Notes from './pages/Notes'
import Material from './pages/Material'
import Profile from './pages/Profile'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'

export default function App() {
  if (!isConfigured) return <SetupMissing />
  return (
    <AuthProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
    </AuthProvider>
  )
}

function Gate() {
  const { session, recovery } = useAuth()
  if (session === undefined) return <div className="splash"><Logo variant="full" /></div>
  if (!session) return <Login />
  if (recovery) return <ResetPassword />

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/aufgaben" element={<Tasks />} />
        <Route path="/aufgaben/:id" element={<TaskDetail />} />
        <Route path="/projekte" element={<Projects />} />
        <Route path="/projekte/:id" element={<ProjectDetail />} />
        <Route path="/termine" element={<Events />} />
        <Route path="/termine/:id" element={<EventDetail />} />
        <Route path="/songs" element={<Songs />} />
        <Route path="/setlists/:id" element={<SetlistDetail />} />
        <Route path="/notizen" element={<Notes />} />
        <Route path="/material" element={<Material />} />
        <Route path="/material/:folderId" element={<Material />} />
        <Route path="/profil" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

function SetupMissing() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo"><Logo variant="full" /><span>Orga</span></div>
        <div className="alert alert-error">
          Supabase ist noch nicht verbunden. Trage <code>VITE_SUPABASE_URL</code> und <code>VITE_SUPABASE_ANON_KEY</code> ein
          (lokal in <code>.env.local</code>, für GitHub Pages als Repository-Secrets). Details stehen in der README.
        </div>
      </div>
    </div>
  )
}
