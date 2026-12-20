import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "./database.types"

type Client = SupabaseClient<Database>
export const googleCallback = "/recruiter/google/callback"
const pendingKey = "hi-skill.recruiter.google"
const errors: Record<string, string> = {
  suspended: "This recruiter account is suspended. Contact HI Skill.",
  unregistered: "No approved recruiter account is registered for this Google email.",
  unauthorized: "This Google account is not authorized for recruiter access.",
  unverified: "Your company must be verified before Google sign-in.",
  revoked: "Google approval changed. Sign in again or contact your administrator.",
  failed: "Google sign-in could not be verified. Try again using your username.",
  unlinked: "This Google account is unregistered or not connected. Ask an administrator to approve your email, then sign in with your username and connect Google from Overview.",
  disabled: "Google sign-in is not enabled. Use your username and password.",
  cancelled: "Google sign-in was cancelled or access was denied.",
  expired: "This Google sign-in has expired. Start again in this tab.",
}

/** Raised when the Supabase project has Google sign-in switched off. */
export class GoogleDisabled extends Error {
  constructor() {
    super(errors.disabled)
  }
}

/** Reads the project's public sign-in settings. Null when they can't be read,
    so a passing network problem doesn't block a provider that is switched on. */
export async function googleProviderEnabled(url: string, key: string, fetcher: typeof fetch = fetch) {
  try {
    const response = await fetcher(url.replace(/\/+$/, "") + "/auth/v1/settings", { headers: { apikey: key } })
    if (!response.ok) return null
    const body = await response.json()
    const google = body?.external?.google
    return typeof google === "boolean" ? google : null
  } catch {
    return null
  }
}

export function googleMessage(reason: string) {
  return Object.hasOwn(errors, reason) ? errors[reason] : errors.failed
}

// Auth JS saves a session during exchange, before the application can approve it.
// Keep that session in memory and carry only SDK PKCE verifiers across the redirect.
// A per-flow storage key also isolates the SDK's cross-tab auth notifications.
export function googleExchange(url: string, key: string, id: string) {
  const memory = new Map<string, string>()
  return createClient<Database>(url, key, {
    auth: {
      flowType: "pkce", detectSessionInUrl: false, autoRefreshToken: false,
      storageKey: pendingKey + "." + id,
      storage: {
        getItem: name => name.endsWith("-code-verifier")
          ? sessionStorage.getItem(name) : memory.get(name) ?? null,
        setItem(name, value) {
          if (name.endsWith("-code-verifier")) sessionStorage.setItem(name, value)
          else memory.set(name, value)
        },
        removeItem(name) {
          if (name.endsWith("-code-verifier")) sessionStorage.removeItem(name)
          else memory.delete(name)
        },
      },
    },
  })
}

type Exchange = (id: string) => Client

export async function startGoogle(main: Client, exchange: Exchange, linkUserId?: string) {
  const id = crypto.randomUUID()
  const client = exchange(id)
  if (linkUserId) {
    const { data: { session } } = await main.auth.getSession()
    if (!session || session.user.id !== linkUserId) throw new Error(errors.unauthorized)
    const { data, error } = await client.auth.setSession({
      access_token: session.access_token, refresh_token: session.refresh_token,
    })
    if (error || data.user?.id !== linkUserId || data.user.app_metadata.role !== "recruiter")
      throw new Error(errors.unauthorized)
  }
  const options = {
    redirectTo: window.location.origin + googleCallback,
    queryParams: { prompt: "select_account" },
    skipBrowserRedirect: true,
  }
  const { data, error } = linkUserId
    ? await client.auth.linkIdentity({ provider: "google", options })
    : await client.auth.signInWithOAuth({ provider: "google", options })
  if (error || !data.url || !data.flowId) throw new Error(errors.failed)
  sessionStorage.setItem(pendingKey, JSON.stringify({ id, flowId: data.flowId, linkUserId, started: Date.now() }))
  window.location.assign(data.url)
}

export async function googleStatus(client: Client) {
  const { data, error } = await client.rpc("recruiter_google_status")
  return error || !data ? "failed" : data
}

// Only accept the PKCE exchange from this tab. Never fall back to a prior session.
export async function finishGoogle(main: Client, exchange: Exchange, params: URLSearchParams) {
  const pending = sessionStorage.getItem(pendingKey)
  sessionStorage.removeItem(pendingKey)
  if (!pending) return "expired"
  let state
  try {
    state = JSON.parse(pending)
  } catch {
    return "expired"
  }
  const { id, flowId, linkUserId, started } = state ?? {}
  const age = Date.now() - started
  if (!id || !flowId || !Number.isFinite(started) || age < 0 || age >= 600_000) return "expired"
  if (params.has("sb_flow_id") && params.get("sb_flow_id") !== flowId) return "expired"
  const code = params.get("code")
  const reason = params.get("error_code") || params.get("error")
  if (reason === "user_banned") return "suspended"
  if (reason === "provider_disabled") return "disabled"
  if (reason === "identity_already_exists") return "unauthorized"
  if (reason === "access_denied") return "cancelled"
  if (!code || reason) return "unlinked"
  const client = exchange(id)
  const { data, error } = await client.auth.exchangeCodeForSession(code, { flowId })
  if (error || !data.session) return error?.code === "user_banned" ? "suspended" : "unlinked"
  let promoted = false
  try {
    const fresh = await client.auth.getUser()
    const user = fresh.data.user
    if (!user || fresh.error || user.id !== data.session.user.id ||
        (linkUserId && user.id !== linkUserId) || user.app_metadata?.role !== "recruiter" ||
        data.session.user.app_metadata?.role !== "recruiter") return "unauthorized"
    const status = await googleStatus(client)
    if (status !== "approved") return status
    const current = await main.auth.getSession()
    if (current.error || current.data.session?.user.id !== linkUserId) return "expired"
    const result = await main.auth.setSession({
      access_token: data.session.access_token, refresh_token: data.session.refresh_token,
    })
    if (result.error) return "failed"
    if (result.data.user?.id !== user.id || result.data.user.app_metadata.role !== "recruiter") {
      await main.auth.signOut({ scope: "local" })
      return "unauthorized"
    }
    promoted = true
    return "approved"
  } finally {
    if (!promoted) await client.auth.signOut({ scope: "local" })
  }
}
