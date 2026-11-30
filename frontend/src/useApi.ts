import { useEffect, useState } from 'react'
import { api } from './api'

export function useApi<T>(path: string) {
  const [state, setState] = useState<{ path?: string; data?: T; error?: string }>({})

  useEffect(() => {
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

  const loading = state.path !== path
  return {
    data: loading ? undefined : state.data,
    error: loading ? undefined : state.error,
    loading,
  }
}