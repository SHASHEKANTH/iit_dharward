import { GoogleDisabled, googleCallback, googleExchange, googleProviderEnabled } from "./recruiterGoogle"
import { syntheticEmail } from "./recruiterAuth"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "./database.types"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const configured = Boolean(url && key)

// Only the publishable key is used in the browser. Row Level Security in the
// database decides what each signed-in person can read or change.
export const supabase = createClient<Database>(url ?? "http://invalid.local", key ?? "missing", {
  auth: {
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: window.location.pathname.replace(/\/+$/, "").toLowerCase() !== googleCallback,
  },
})

export function recruiterExchange(id: string) {
  if (!url || !key) throw new Error("Supabase is not configured.")
  return googleExchange(url, key, id)
}

/** true or false when Supabase says; null when it couldn't be checked. */
export async function googleSignInEnabled() {
  if (!url || !key) return false
  return googleProviderEnabled(url, key)
}

/** Stops before leaving the page when Google sign-in is switched off in Supabase. */
export async function ensureGoogleEnabled() {
  if (!url || !key) throw new Error("Supabase is not configured.")
  if ((await googleProviderEnabled(url, key)) === false) throw new GoogleDisabled()
}

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api/v1"
export const RECRUITER_EMAIL_DOMAIN =
  (import.meta.env.VITE_RECRUITER_EMAIL_DOMAIN as string | undefined) ?? "recruiters.hiskill.invalid"

export function recruiterEmail(username: string) {
  return syntheticEmail(username, RECRUITER_EMAIL_DOMAIN)
}

/** Turns database and network errors into a sentence a person can act on. */
export function explain(error: unknown): string {
  if (!error) return ""
  const raw =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : typeof error === "object" && error && "message" in error
          ? String((error as { message: unknown }).message)
          : "Something went wrong."
  if (/Failed to fetch|NetworkError|Load failed/i.test(raw))
    return "HI Skill couldn't be reached. Check your connection and try again."
  if (/Invalid login credentials/i.test(raw)) return "The email or password doesn't match an account."
  if (/Email not confirmed/i.test(raw))
    return "Confirm your email first. Open the link we sent, then sign in."
  if (/duplicate key|already exists|unique/i.test(raw)) return "That already exists. Use a different value."
  if (/row-level security|permission denied/i.test(raw))
    return "You don't have permission to do that with this account."
  if (/violates check constraint/i.test(raw)) return "One of the values isn't in the allowed format."
  return raw
}
