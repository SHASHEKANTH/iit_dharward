import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router"
import { Button } from "@/components/ui/button"
import { ensureGoogleEnabled, explain, googleSignInEnabled, RECRUITER_EMAIL_DOMAIN, recruiterExchange, supabase } from "@/lib/supabase"
import { finishGoogle, GoogleDisabled, googleMessage, startGoogle } from "@/lib/recruiterGoogle"
import {
  authenticateRecruiter, changeRecruiterPassword, checkRecruiterLogin, EmailNotConfirmed, recruiterDestination,
  recruiterLoginEmail, resendConfirmation, signUpEmployer,
} from "@/lib/recruiterAuth"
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

/** Used after a reset email, and for recruiter setup and password changes. */
export function NewPassword({ firstTime = false }: { firstTime?: boolean }) {
  const { session, ready, role, signOut } = useAuth()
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
    if (role === "recruiter") {
      try {
        await changeRecruiterPassword(supabase.auth, password)
        navigate("/recruiter/sign-in", { replace: true, state: { passwordSaved: true } })
      } catch (err) {
        setError(err instanceof Error ? err.message : "Please sign in again.")
      } finally {
        setPending(false)
      }
      return
    }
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
          ? "Choose a private password. You will sign in again after saving."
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
          minLength={role === "recruiter" ? 12 : 8}
          required
          hint={role === "recruiter" ? "At least 12 characters." : "At least 8 characters."}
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
      {role === "recruiter" && (
        <Button variant="ghost" disabled={pending} onClick={() => void signOut()}>
          Sign out
        </Button>
      )}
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
  // An employer's confirmation link signs in without a password; the company
  // dashboard needs a password sign-in, so send them there.
  if (ready && session && role === "recruiter") return <EmployerConfirmed />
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

function EmployerConfirmed() {
  const navigate = useNavigate()
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void supabase.auth.signOut({ scope: "local" }).then(() =>
      navigate("/recruiter/sign-in", { replace: true, state: { emailConfirmed: true } }),
    )
  }, [navigate])
  return <div className="splash">Email confirmed. Opening employer sign-in…</div>
}

export function EmployerRegister() {
  const { session, role } = useAuth()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState<{ email: string; confirm: boolean } | null>(null)
  if (session && role && !pending) return <Navigate to={homeFor(role)} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get("email")).trim().toLowerCase()
    setPending(true)
    setError("")
    try {
      const result = await signUpEmployer(supabase.auth, {
        email,
        password: String(form.get("password")),
        confirm: String(form.get("confirm")),
        fullName: String(form.get("name")),
        company: String(form.get("company")),
        jobTitle: String(form.get("title") ?? ""),
      }, `${window.location.origin}/auth/callback`)
      setDone({ email, ...result })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration is unavailable. Try again shortly.")
    } finally {
      setPending(false)
    }
  }

  const aside = "Employers see only what students choose to share with them, and only after HI Skill has checked the company."
  if (done)
    return (
      <AuthFrame
        title={done.confirm ? "Check your email" : "Account created"}
        intro={done.confirm ? `We sent a confirmation link to ${done.email}.` : "Sign in with your email and password."}
        aside={aside}
      >
        {done.confirm && (
          <Notice title="Open the link, then sign in">
            <p>
              After confirming, sign in on the recruiter sign-in page with this email and your password to register
              your company. If the email doesn't arrive within a few minutes, check your spam folder.
            </p>
          </Notice>
        )}
        <Button asChild>
          <Link to="/recruiter/sign-in">Go to recruiter sign-in</Link>
        </Button>
      </AuthFrame>
    )

  return (
    <AuthFrame
      title="Register as an employer"
      intro="Create your login, then add your company. HI Skill checks every company before its jobs reach students."
      aside={aside}
    >
      <form className="form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <TextField label="Company name" name="company" autoComplete="organization" required minLength={2} maxLength={120} />
        <TextField label="Your full name" name="name" autoComplete="name" required maxLength={80} />
        <TextField label="Your job title" name="title" autoComplete="organization-title" maxLength={120} hint="Optional." />
        <TextField label="Work email" name="email" type="email" autoComplete="email" required />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          hint="At least 12 characters."
        />
        <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" required minLength={12} />
        <label className="check">
          <input type="checkbox" required />
          <span>
            I have read the{" "}
            <Link className="link" to="/privacy" target="_blank">
              privacy notice
            </Link>{" "}
            and I'm registering on behalf of this company.
          </span>
        </label>
        <Submit pending={pending} size="lg">
          Create employer account
        </Submit>
        <p className="muted small">
          Already registered?{" "}
          <Link className="link" to="/recruiter/sign-in">
            Sign in
          </Link>
        </p>
      </form>
    </AuthFrame>
  )
}

export function RecruiterGoogleCallback() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState("")
  const request = useRef<Promise<string> | null>(null)
  useEffect(() => {
    let active = true
    if (!request.current) {
      const callback = new URLSearchParams(params)
      const hash = new URLSearchParams(window.location.hash.slice(1))
      for (const key of ["error", "error_code"]) {
        if (hash.has(key)) callback.set(key, hash.get(key)!)
      }
      window.history.replaceState(window.history.state, "", window.location.pathname)
      request.current = finishGoogle(supabase, recruiterExchange, callback).catch(() => "failed")
    }
    request.current.then(status => {
      if (!active) return
      if (status === "approved") navigate("/recruiter", { replace: true })
      else setError(googleMessage(status))
    })
    return () => { active = false }
  }, [navigate, params])
  return (
    <AuthFrame title={error ? "Google sign-in unavailable" : "Checking recruiter access"}>
      {error && <Notice tone="error">{error}</Notice>}
      {error && <Link className="link" to="/recruiter/sign-in" replace>Return to recruiter sign-in</Link>}
    </AuthFrame>
  )
}

export function RecruiterSignIn() {
  const { session, ready, role, signOut } = useAuth()
  const [params] = useSearchParams()
  const location = useLocation()
  const demo = import.meta.env.DEV && import.meta.env.VITE_RECRUITER_DEMO
  const setup = !demo && params.get("setup") === "1"
  const navigate = useNavigate()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState("")
  const [resent, setResent] = useState("")
  const [google, setGoogle] = useState<boolean | null>(null)
  useEffect(() => {
    let active = true
    void googleSignInEnabled().then((on) => active && setGoogle(on)).catch(() => active && setGoogle(null))
    return () => { active = false }
  }, [])
  if (!ready) return null
  if (session && !pending) {
    if (role === "recruiter" && !setup) return <Navigate to={recruiterDestination(session.user)} replace />
    return (
      <AuthFrame title="Already signed in" intro="Sign out before using another account or a setup code.">
        <Button onClick={() => void signOut()}>Sign out</Button>
        <Link to={homeFor(role)}>Return to dashboard</Link>
      </AuthFrame>
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const login = String(form.get("username"))
    const problem = checkRecruiterLogin(login)
    if (problem) return setError(problem)
    setPending(true)
    setError("")
    setUnconfirmed("")
    setResent("")
    try {
      const destination = await authenticateRecruiter(
        supabase.auth, recruiterLoginEmail(login, RECRUITER_EMAIL_DOMAIN), String(form.get("credential")), setup,
      )
      navigate(destination, { replace: true })
    } catch (err) {
      if (err instanceof EmailNotConfirmed) setUnconfirmed(err.email)
      setError(err instanceof Error ? err.message : "Sign-in unavailable. Try again shortly.")
      setPending(false)
    }
  }

  async function resend() {
    setResent("")
    try {
      await resendConfirmation(supabase.auth, unconfirmed, `${window.location.origin}/auth/callback`)
      setResent(`A new confirmation link is on its way to ${unconfirmed}. Check your spam folder too.`)
    } catch (err) {
      setResent(err instanceof Error ? err.message : "The confirmation email couldn't be sent.")
    }
  }

  return (
    <AuthFrame
      title={setup ? "Set or reset your password" : "Recruiter sign-in"}
      intro={setup ? "Enter your username and the single-use code from HI Skill." : "Use your recruiter username or work email, and your password."}
      aside="HI Skill checks every company before its jobs reach students. Students only hear from real companies."
    >
      {demo && <Notice>Local demo with sample data. Sign in as jakkularohit.</Notice>}
      {!setup && !demo && google !== false && (
        <div className="stack" style={gap(8)}>
          <Button type="button" variant="outline" size="lg" disabled={pending} onClick={async () => {
            setPending(true)
            setError("")
            try {
              await ensureGoogleEnabled()
              await startGoogle(supabase, recruiterExchange)
            } catch (err) {
              setPending(false)
              setError(err instanceof GoogleDisabled ? err.message : googleMessage("failed"))
            }
          }}>Continue with Google</Button>
          <p className="small muted">First time? Sign in with your username and connect your approved Google account from Overview.</p>
        </div>
      )}
      {!setup && location.state?.passwordSaved && <Notice>Password saved. Sign in with your new password.</Notice>}
      {!setup && location.state?.emailConfirmed && (
        <Notice tone="success">Email confirmed. Sign in with your work email and password to register your company.</Notice>
      )}
      <form key={String(setup)} className="form" onSubmit={submit}>
        {error && (
          <Notice tone="error">
            {error}
            {unconfirmed && (
              <>
                <Button type="button" size="sm" variant="outline" style={{ marginTop: 10 }} onClick={() => void resend()}>
                  Send the confirmation email again
                </Button>
                {resent && <p className="small" style={{ marginTop: 8 }}>{resent}</p>}
              </>
            )}
          </Notice>
        )}
        <TextField
          label={setup ? "Username" : "Username or work email"}
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <TextField
          label={setup ? "Single-use code" : "Password"}
          name="credential"
          type="password"
          autoComplete={setup ? "one-time-code" : "current-password"}
          required
        />
        <Submit pending={pending} size="lg">
          {setup ? "Continue" : "Sign in"}
        </Submit>
      </form>
      {!demo && <>
      <Link className="link small" to={setup ? "/recruiter/sign-in" : "/recruiter/sign-in?setup=1"} onClick={() => setError("")}>
        {setup ? "Sign in with a password" : "Use a setup or password reset code"}
      </Link>
      {!setup && (
        <p className="small">
          New employer?{" "}
          <Link className="link" to="/recruiter/register">
            Register your company
          </Link>
        </p>
      )}
      <p className="muted small">
        Need a code? Ask your HI Skill administrator or{" "}
        <Link className="link" to="/contact">
          Contact HI Skill
        </Link>
      </p>
      </>}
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
