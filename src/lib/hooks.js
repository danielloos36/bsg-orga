import { useCallback, useEffect, useRef, useState } from 'react'

/** Ruft fn auf, sobald die App wieder in den Vordergrund kommt (Handy!). */
export function useRefetchOnFocus(fn) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') ref.current()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])
}

/** Lädt Daten mit einer async-Funktion; lädt neu bei Änderung von deps. */
export function useQuery(fetcher, deps = []) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const ref = useRef(fetcher)
  ref.current = fetcher

  const reload = useCallback(async () => {
    try {
      setData(await ref.current())
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload() }, deps)
  useRefetchOnFocus(reload)

  return { data, error, loading: data === null && !error, reload, setData }
}
