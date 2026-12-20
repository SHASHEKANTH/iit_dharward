import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import type { Session } from "@supabase/supabase-js"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "./supabase"
import type { Tables } from "./database.types"

export type Role = "student" | "recruiter" | "admin"

type AuthState = {
  session: Session | null
  ready: boolean
  account: Tables<"users"> | null
  googleSession: string | null
  accountLoading: boolean
  /** Role from the server-only app_metadata; never from user-editable data. */
  role: Role | null
  aal: "aal1" | "aal2" | null
  signOut: () => Promise<void>
  refreshAccount: () => void
}

const AuthContext = createContext<AuthState | null>(null)

function claims(session: Session | null): { aal: "aal1" | "aal2" | null; googleSession?: string } {
  if (!session) return { aal: null }
  try {
    const payload = JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))
    return {
      aal: payload.aal === "aal2" ? "aal2" : "aal1",
      googleSession: payload.amr?.some((entry: { method: string }) => entry.method === "oauth")
        ? payload.session_id ?? "unknown" : undefined,
    }
  } catch {
    return { aal: "aal1" }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const queryClient = useQueryClient()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  const account = useQuery({
    queryKey: ["account", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("*").eq("id", userId!).maybeSingle()
      if (error) throw error
      return data
    },
  })

  const metaRole = session?.user.app_metadata?.role
  const role: Role | null = session ? (metaRole === "admin" || metaRole === "recruiter" ? metaRole : "student") : null

  const token = claims(session)
  const value: AuthState = {
    session,
    ready,
    account: account.data ?? null,
    accountLoading: account.isLoading,
    role,
    aal: token.aal,
    googleSession: token.googleSession ?? null,
    signOut: async () => {
      await supabase.auth.signOut()
      queryClient.clear()
    },
    refreshAccount: () => void account.refetch(),
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error("useAuth must be used inside AuthProvider")
  return value
}

export function homeFor(role: Role | null) {
  return role === "admin" ? "/admin" : role === "recruiter" ? "/recruiter" : "/student"
}
