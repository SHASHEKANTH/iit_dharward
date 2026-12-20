import type { Session, SupabaseClient, User } from "@supabase/supabase-js"

type Auth = SupabaseClient["auth"]

export function syntheticEmail(username: string, domain: string) {
  return `${username.trim().toLowerCase()}@${domain.trim().toLowerCase()}`
}

/** Admin-created recruiters sign in with a username; self-registered employers with their email. */
export function recruiterLoginEmail(input: string, domain: string) {
  const value = input.trim().toLowerCase()
  return value.includes("@") ? value : syntheticEmail(value, domain)
}

export function checkRecruiterLogin(input: string) {
  const value = input.trim().toLowerCase()
  if (value.includes("@"))
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? "" : "Enter a valid work email address."
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(value)
    ? ""
    : "Usernames use 3–40 lowercase letters, numbers, dots, dashes or underscores."
}

export type EmployerSignup = {
  email: string
  password: string
  confirm: string
  fullName: string
  company: string
  jobTitle?: string
}

export function checkEmployerSignup(form: EmployerSignup) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return "Enter a valid work email address."
  if (!form.fullName.trim()) return "Enter your name."
  if (form.company.trim().length < 2) return "Enter your company name."
  if (form.password.length < 12) return "Use a password of at least 12 characters."
  if (form.password !== form.confirm) return "The two passwords don't match."
  return ""
}

/**
 * Creates an employer login. The database gives a new email sign-up marked
 * account_type=employer the recruiter role; the company is registered after
 * the first password sign-in and starts as "pending" until HI Skill checks it.
 */
export async function signUpEmployer(auth: Auth, form: EmployerSignup, redirectTo: string) {
  const problem = checkEmployerSignup(form)
  if (problem) throw new Error(problem)
  const { data, error } = await auth.signUp({
    email: form.email.trim().toLowerCase(),
    password: form.password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        account_type: "employer",
        display_name: form.fullName.trim().slice(0, 80),
        company_name: form.company.trim().slice(0, 120),
        job_title: form.jobTitle?.trim().slice(0, 120) || undefined,
      },
    },
  })
  if (error) {
    failure("employer-signup", error)
    if (error.status === 429) throw new Error("Too many attempts. Please try again later.")
    if (error.code === "weak_password") throw new Error("Choose a stronger password.")
    if (error.code === "user_already_exists") throw new Error("An account already uses this email. Sign in instead.")
    if (!error.status || error.status >= 500) throw new Error("Registration is unavailable. Try again shortly.")
    throw new Error(error.message)
  }
  // With email confirmation on there is no session yet; Supabase returns an
  // empty identities list when the address is already registered.
  if (data.session) await auth.signOut({ scope: "local" })
  return { confirm: !data.session }
}

export class EmailNotConfirmed extends Error {
  email: string
  constructor(email: string) {
    super("Confirm your email first. Open the link we sent you, then sign in again.")
    this.email = email
  }
}

/** Sends the sign-up confirmation link again. */
export async function resendConfirmation(auth: Auth, email: string, redirectTo: string) {
  const { error } = await auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } })
  if (error) {
    failure("resend", error)
    if (error.status === 429) throw new Error("An email was sent recently. Wait a minute, then try again.")
    throw new Error("The confirmation email couldn't be sent. Try again shortly or contact HI Skill.")
  }
}

export function recruiterDestination(user: User) {
  return user.app_metadata?.recruiter_password_set === true
    ? "/recruiter"
    : "/recruiter/set-password"
}

export function recruiterSession(session: Session | null) {
  return session?.user.app_metadata?.role === "recruiter" ? session.user : null
}

function failure(stage: string, error: { status?: number; code?: string } | null) {
  const allowed = ["invalid_credentials", "user_banned", "email_not_confirmed",
    "otp_expired", "over_request_rate_limit", "weak_password", "same_password"]
  const code = error?.code && allowed.includes(error.code) ? error.code : "other"
  console.warn("Recruiter authentication", { stage, status: error?.status, code })
}

export async function authenticateRecruiter(auth: Auth, email: string, value: string, setup: boolean) {
  const { data, error } = setup
    ? await auth.verifyOtp({ type: "recovery", email, token: value.trim() })
    : await auth.signInWithPassword({ email, password: value })
  if (error || !data.session) {
    failure(setup ? "recovery" : "password", error)
    if (error?.status === 429) throw new Error("Too many attempts. Please try again later.")
    if (!setup && error?.code === "email_not_confirmed") throw new EmailNotConfirmed(email)
    if (!error?.status || error.status >= 500) throw new Error("Sign-in unavailable. Try again shortly.")
    throw new Error(setup
      ? "This code is invalid or expired. Ask HI Skill for a new code."
      : "Sign-in failed. Check your username or email and password, or contact HI Skill.")
  }
  const user = recruiterSession(data.session)
  if (!user || user.email !== email) {
    failure(user ? "identity" : "role", null)
    await auth.signOut({ scope: "local" })
    throw new Error("This account could not be verified for recruiter access. Contact HI Skill.")
  }
  return setup ? "/recruiter/set-password" : recruiterDestination(user)
}

export async function changeRecruiterPassword(auth: Auth, password: string) {
  if (password.length < 12) throw new Error("Use at least 12 characters.")
  const { data, error } = await auth.getUser()
  if (error || data.user?.app_metadata?.role !== "recruiter") {
    failure("password-role", error)
    throw new Error("Sign in again with your recruiter account.")
  }
  const result = await auth.updateUser({ password })
  if (result.error) {
    failure("change", result.error)
    throw new Error("Could not save the password. Use a different strong password or request a new code.")
  }
  // A fresh password login obtains the new server-controlled setup claim.
  const logout = await auth.signOut()
  if (logout.error) throw new Error("Password saved. Sign out and sign in again.")
}
