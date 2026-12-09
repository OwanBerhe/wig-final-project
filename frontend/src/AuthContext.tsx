import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { api, TOKEN_KEY } from './api'

export type User = {
  user_id: number
  email: string
  username: string
  role: string
  location?: string | null
  bio?: string | null
  show_history?: boolean
  avatar_url?: string | null
  banner_url?: string | null
  // When the handle can next be changed (null = now); see Settings
  username_change_available_at?: string | null
}

type RegisterData = {
  email: string
  username: string
  role: string
  password: string
}

type AuthValue = {
  user: User | null
  token: string | null
  login: (email: string, password: string) => Promise<void>
  register: (data: RegisterData) => Promise<void>
  logout: () => void
  // Call after changing your profile so the nav avatar etc. update
  setProfile: (user: User) => void
}

const AuthContext = createContext<AuthValue | null>(null)
const USER_KEY = 'user'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(localStorage.getItem(TOKEN_KEY))
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem(USER_KEY)
    try {
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const setProfile = useCallback((next: User) => {
    localStorage.setItem(USER_KEY, JSON.stringify(next))
    setUser(next)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    setToken(null)
    setUser(null)
  }, [])

  // On load, refresh the saved profile. A token for a deleted account or an
  // expired token signs you out.
  useEffect(() => {
    if (!token) return
    api<User>('/users/me')
      .then(setProfile)
      .catch((e: Error) => {
        if (/token|not found/i.test(e.message)) logout()
      })
  }, [token, setProfile, logout])

  async function login(email: string, password: string) {
    const data = await api<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    localStorage.setItem(TOKEN_KEY, data.token)
    setProfile(data.user)
    setToken(data.token)
  }

  async function register(data: RegisterData) {
    await api('/auth/register', { method: 'POST', body: JSON.stringify(data) })
    await login(data.email, data.password)
  }

  return (
    <AuthContext.Provider value={{ user, token, login, register, logout, setProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
