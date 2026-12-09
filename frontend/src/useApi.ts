import { useEffect, useState } from 'react'
import { api } from './api'

// Fetches `path` whenever it changes. Pass null to skip fetching
// (for example, a form that only loads existing data when editing).
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ path?: string | null; data?: T; error?: string }>({})

  useEffect(() => {
    if (path === null) return
    let cancelled = false
    api<T>(path)
      .then((data) => {
        if (!cancelled) setState({ path, data })
      })
      .catch((e: Error) => {
        if (!cancelled) setState({ path, error: e.message })
      })
    return () => {
      cancelled = true
    }
  }, [path])

  const loading = path !== null && state.path !== path
  const current = path !== null && !loading
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : undefined,
    loading,
  }
}
