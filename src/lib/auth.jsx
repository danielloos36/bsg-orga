import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase'

const AuthContext = createContext(null)

// Kommt der Nutzer über den "Passwort zurücksetzen"-Link, hängt ?reset=1 an der URL.
const startedInRecovery = new URLSearchParams(window.location.search).has('reset')

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = lädt noch
  const [recovery, setRecovery] = useState(startedInRecovery)
  const [members, setMembers] = useState([])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setRecovery(false)
      // ?code=… bzw. ?reset=1 aus der Adresszeile entfernen
      if (window.location.search) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash)
      }
    })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id ?? null

  const reloadMembers = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('id, name').order('name')
    setMembers(data ?? [])
  }, [])

  useEffect(() => {
    if (userId) reloadMembers()
    else setMembers([])
  }, [userId, reloadMembers])

  const memberName = useCallback(
    (id) => members.find((m) => m.id === id)?.name ?? 'Unbekannt',
    [members],
  )

  const value = {
    session,
    user: session?.user ?? null,
    userId,
    me: members.find((m) => m.id === userId) ?? null,
    members,
    memberName,
    reloadMembers,
    recovery,
    endRecovery: () => setRecovery(false),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
