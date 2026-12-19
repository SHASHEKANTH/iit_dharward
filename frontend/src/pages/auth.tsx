import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { Button } from "@/components/ui/button"
import { explain, recruiterEmail, supabase } from "@/lib/supabase"
import { homeFor, useAuth, type Role } from "@/lib/auth"
import { gap, Logo, Notice, Submit, TextField, useTitle } from "@/ui"

/* ------------------------------------------------------------------ frame */

function AuthFrame({
  title,
  intro,
  aside,
  children,
}: {
  title: string
  intro?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  useTitle(title)
  return (
    <div className="auth">
      <aside className="auth-aside" aria-hidden="true">
        <Logo />
        <img className="art" src="/library.webp" alt="" />
        <blockquote>
          {aside ??
            "Every skill on your HI Skill record points to the work that shows it, and you decide who sees it."}
        </blockquote>
      </aside>
      <main className="auth-main" id="main" tabIndex={-1}>
        <div className="auth-card">
          <div className="auth-mobile-logo">
            <Logo />
          </div>
          <div className="stack" style={gap(8)}>
            <h1>{title}</h1>
            {intro && <p className="muted">{intro}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}

function useNext(role: Role) {
  const [params] = useSearchParams()
  const next = params.get("next")
  // Only same-site paths, never an absolute URL from the query string.
  return next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(role)
}

/* ---------------------------------------------------------------- student */

export function SignIn() {
  const { session, role } = useAuth()
  const navigate = useNavigate()
  const next = useNext("student")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  if (session && role && !pending) return <Navigate to={role === "student" ? next : homeFor(role)} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError("")
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    })
    setPending(false)
    if (error) return setError(explain(error))
    const signedRole = data.user.app_metadata?.role
    if (signedRole === "recruiter" || signedRole === "admin") {
      await supabase.auth.signOut()
      return setError(
        signedRole === "recruiter"
          ? "This is a recruiter account. Use the recruiter sign-in page."
          : "This is an administrator account. Use the administrator sign-in page.",
      )
    }
    navigate(next, { replace: true })
  }

  return (
    <AuthFrame title="Sign in" intro="Welcome back. Sign in to your student account.">
      <form className="form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Submit pending={pending} size="lg">
          Sign in
        </Submit>
        <div className="spread small">
          <Link className="link" to="/forgot-password">
            Forgot your password?
          </Link>
          <span className="muted">
            New to HI Skill?{" "}
            <Link className="link" to="/register">
              Create an account
            </Link>
          </span>
        </div>
      </form>
      <p className="muted small">
        Recruiter?{" "}
        <Link className="link" to="/recruiter/sign-in">
          Use the recruiter sign-in
        </Link>
      </p>
    </AuthFrame>
  )
}

export function Register() {
  const { session, role } = useAuth()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [sentTo, setSentTo] = useState("")
  if (session && role) return <Navigate to={homeFor(role)} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = String(form.get("password"))
    if (password !== String(form.get("confirm"))) return setError("The two passwords don't match.")
    setPending(true)
    setError("")
    const email = String(form.get("email")).trim()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: String(form.get("name")).trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    })
    setPending(false)
    if (error) return setError(explain(error))
    // When email confirmation is on, Supabase returns no session and an empty
    // identities list for an address that is already registered.
    if (!data.session) setSentTo(email)
  }

  if (sentTo)
    return (
      <AuthFrame title="Check your email" intro={`We sent a confirmation link to ${sentTo}.`}>
        <Notice title="Open the link to finish creating your account">
          <p>
            The link works in this browser. If it doesn't arrive within a few minutes, check your
            spam folder.
          </p>
        </Notice>
        <Button asChild variant="outline">
          <Link to="/sign-in">Go to sign-in</Link>
        </Button>
      </AuthFrame>
    )

  return (
    <AuthFrame
      title="Create your student account"
      intro="Free for students. Your profile and files stay private until you share them."
    >
      <form className="form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <TextField label="Full name" name="name" autoComplete="name" required maxLength={80} />
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
        />
        <TextField
          label="Confirm password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
        <label className="check">
          <input type="checkbox" required />
          <span>
            I have read the{" "}
            <Link className="link" to="/privacy" target="_blank">
              privacy notice
            </Link>
            .
          </span>
        </label>
        <Submit pending={pending} size="lg">
          Create account
        </Submit>
        <p className="muted small">
          Already registered?{" "}
          <Link className="link" to="/sign-in">
            Sign in
          </Link>
        </p>
      </form>
    </AuthFrame>
  )
}

export function ForgotPassword() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError("")
    const { error } = await supabase.auth.resetPasswordForEmail(String(form.get("email")).trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setPending(false)
    if (error) setError(explain(error))
    else setSent(true)
  }
  return (
    <AuthFrame title="Reset your password" intro="We'll email you a link to choose a new password.">
      {sent ? (
        <Notice tone="success" title="Check your email">
          <p>If an account uses that address, the reset link is on its way.</p>
        </Notice>
      ) : (
        <form className="form" onSubmit={submit}>
          {error && <Notice tone="error">{error}</Notice>}
          <TextField label="Email" name="email" type="email" autoComplete="email" required />
          <Submit pending={pending} size="lg">
            Send reset link
          </Submit>
        </form>
      )}
      <Link className="link small" to="/sign-in">
        Back to sign-in
      </Link>
    </AuthFrame>
  )
}

/** Used after a reset email, and by recruiters replacing a one-time password. */
export function NewPassword({ firstTime = false }: { firstTime?: boolean }) {
  const { session, ready, role } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = String(form.get("password"))
    if (password !== String(form.get("confirm"))) return setError("The two passwords don't match.")
    setPending(true)
    setError("")
    const { error } = await supabase.auth.updateUser({ password, data: { password_set: true } })
    setPending(false)
    if (error) return setError(explain(error))
    navigate(homeFor(role), { replace: true })
  }

  if (!ready) return null
  if (!session)
    return (
      <AuthFrame title="This link has expired" intro="Reset links work once, in the browser that asked for them.">
        <Button asChild>
          <Link to="/forgot-password">Send a new link</Link>
        </Button>
      </AuthFrame>
    )
  return (
    <AuthFrame
      title={firstTime ? "Choose your own password" : "Choose a new password"}
      intro={
        firstTime
          ? "Your account was created with a one-time password. Replace it before you continue."
          : undefined
      }
    >
      <form className="form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <TextField
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={firstTime ? 12 : 8}
          required
          hint={firstTime ? "At least 12 characters." : "At least 8 characters."}
        />
        <TextField
          label="Confirm new password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
        />
        <Submit pending={pending} size="lg">
          Save password
        </Submit>
      </form>
    </AuthFrame>
  )
}

export function AuthCallback() {
  const { session, ready, role } = useAuth()
  const [params] = useSearchParams()
  const failure = params.get("error_description")
  if (failure)
    return (
      <AuthFrame title="That link didn't work" intro={failure}>
        <Button asChild>
          <Link to="/sign-in">Go to sign-in</Link>
        </Button>
      </AuthFrame>
    )
  if (ready && session && role) return <Navigate to={homeFor(role)} replace />
  if (ready && !session && !params.get("code"))
    return (
      <AuthFrame title="Email confirmed" intro="Sign in to continue.">
        <Button asChild>
          <Link to="/sign-in">Sign in</Link>
        </Button>
      </AuthFrame>
    )
  return <div className="splash">Finishing sign-in…</div>
}

/* -------------------------------------------------------------- recruiter */

export function RecruiterSignIn() {
  const { session, role } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  if (session && role === "recruiter" && !pending) return <Navigate to="/recruiter" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const username = String(form.get("username")).trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username))
      return setError("Usernames use 3–40 lowercase letters, numbers, dots, dashes or underscores.")
    setPending(true)
    setError("")
    const { data, error } = await supabase.auth.signInWithPassword({
      email: recruiterEmail(username),
      password: String(form.get("password")),
    })
    if (error) {
      setPending(false)
      return setError(
        /Invalid login/i.test(error.message)
          ? "The username or password doesn't match a recruiter account."
          : explain(error),
      )
    }
    if (data.user.app_metadata?.role !== "recruiter") {
      await supabase.auth.signOut()
      setPending(false)
      return setError("The username or password doesn't match a recruiter account.")
    }
    setPending(false)
    navigate(data.user.user_metadata?.password_set ? "/recruiter" : "/recruiter/set-password", {
      replace: true,
    })
  }

  return (
    <AuthFrame
      title="Recruiter sign-in"
      intro="Use the username HI Skill gave you."
      aside="Recruiter accounts are created by HI Skill after the employer is checked. Students only hear from real companies."
    >
      <form className="form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <TextField
          label="Username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Submit pending={pending} size="lg">
          Sign in
        </Submit>
      </form>
      <p className="muted small">
        Forgot your password or need an account?{" "}
        <Link className="link" to="/employers">
          Contact HI Skill
        </Link>
      </p>
    </AuthFrame>
  )
}

/* ------------------------------------------------------------------ admin */

type Factor = { id: string; status: string; factor_type: string }

export function AdminSignIn() {
  const { session, role, aal } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [enrol, setEnrol] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [factorId, setFactorId] = useState("")

  const needsCode = Boolean(session && role === "admin" && aal !== "aal2")

  useEffect(() => {
    if (!needsCode || enrol || factorId) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.auth.mfa.listFactors()
      if (cancelled) return
      if (error) return setError(explain(error))
      const verified = (data.totp as Factor[]).find((f) => f.status === "verified")
      if (verified) return setFactorId(verified.id)
      // Remove half-finished enrolments before starting a new one.
      for (const f of data.all as Factor[])
        if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id })
      const created = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "HI Skill admin" })
      if (cancelled) return
      if (created.error) return setError(explain(created.error))
      setEnrol({ id: created.data.id, qr: created.data.totp.qr_code, secret: created.data.totp.secret })
      setFactorId(created.data.id)
    })()
    return () => {
      cancelled = true
    }
  }, [needsCode, enrol, factorId])

  if (session && role === "admin" && aal === "aal2") return <Navigate to="/admin" replace />

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError("")
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    })
    setPending(false)
    if (error) return setError(explain(error))
    if (data.user.app_metadata?.role !== "admin") {
      await supabase.auth.signOut()
      setError("This isn't an administrator account.")
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = String(new FormData(event.currentTarget).get("code")).replace(/\s/g, "")
    setPending(true)
    setError("")
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
    setPending(false)
    if (error) return setError(/invalid/i.test(error.message) ? "That code isn't right. Try the current one." : explain(error))
    navigate("/admin", { replace: true })
  }

  return (
    <AuthFrame
      title={needsCode ? (enrol ? "Set up your authenticator app" : "Enter your security code") : "Administrator sign-in"}
      intro={
        needsCode
          ? enrol
            ? "Administrator accounts need a second step. Scan this code with an authenticator app, then enter the 6-digit code it shows."
            : "Open your authenticator app and enter the 6-digit code for HI Skill."
          : "For HI Skill staff only."
      }
      aside="Every administrator action is written to an audit log that can't be edited or deleted."
    >
      {error && <Notice tone="error">{error}</Notice>}
      {!needsCode ? (
        <form className="form" onSubmit={signIn}>
          <TextField label="Email" name="email" type="email" autoComplete="username" required />
          <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
          <Submit pending={pending} size="lg">
            Continue
          </Submit>
        </form>
      ) : (
        <form className="form" onSubmit={verify}>
          {enrol && (
            <div className="stack" style={gap(12)}>
              <img className="qr" src={enrol.qr} alt="QR code for your authenticator app" />
              <p className="small muted">Can't scan it? Enter this key in the app instead:</p>
              <code className="secret">{enrol.secret}</code>
            </div>
          )}
          <TextField
            label="6-digit code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            required
            disabled={!factorId}
          />
          <Submit pending={pending} size="lg" disabled={!factorId}>
            Verify and continue
          </Submit>
          <Button
            type="button"
            variant="ghost"
            onClick={async () => {
              await supabase.auth.signOut()
              setEnrol(null)
              setFactorId("")
            }}
          >
            Use a different account
          </Button>
        </form>
      )}
    </AuthFrame>
  )
}
