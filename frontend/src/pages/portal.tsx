import { useEffect, useState, type ReactNode } from "react"
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router"
import type { LucideIcon } from "lucide-react"
import { LogOut, Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useQuery } from "@tanstack/react-query"
import { googleMessage, googleStatus } from "@/lib/recruiterGoogle"
import { supabase } from "@/lib/supabase"
import { homeFor, useAuth, type Role } from "@/lib/auth"
import { gap, initials, Logo, Notice } from "@/ui"

export type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean }

const portalName: Record<Role, string> = {
  student: "Student",
  recruiter: "Recruiter",
  admin: "Administrator",
}
const signInPath: Record<Role, string> = {
  student: "/sign-in",
  recruiter: "/recruiter/sign-in",
  admin: "/admin/sign-in",
}

/** Client-side routing guard. The database (RLS) and API enforce the same rules. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { session, ready, role: current, aal, account, accountLoading, signOut, googleSession } = useAuth()
  const checkGoogle = role === "recruiter" && current === role && !!googleSession
  const approval = useQuery({
    queryKey: ["google-access", googleSession],
    enabled: checkGoogle,
    queryFn: () => googleStatus(supabase),
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
    staleTime: 0,
  })
  const location = useLocation()
  if (!ready || (session && accountLoading)) return <div className="splash">Loading your account…</div>
  if (!session)
    return <Navigate to={`${signInPath[role]}?next=${encodeURIComponent(location.pathname)}`} replace />
  if (current !== role)
    return (
      <div className="page">
        <div className="container stack" style={{ ...gap(16), maxWidth: 560 }}>
          <h1 className="page-title">This area is for {portalName[role].toLowerCase()}s</h1>
          <p className="muted">You're signed in with a {portalName[current ?? "student"].toLowerCase()} account.</p>
          <div className="row">
            <Button asChild>
              <Link to={homeFor(current)}>Go to your dashboard</Link>
            </Button>
            <Button variant="outline" onClick={() => signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    )
  if (role === "admin" && aal !== "aal2") return <Navigate to="/admin/sign-in" replace />
  if (checkGoogle && approval.isLoading) return <div className="splash">Checking recruiter access…</div>
  if (checkGoogle && approval.data !== "approved") return (
    <div className="page container">
      <Notice tone="error">{googleMessage(approval.data ?? "failed")}</Notice>
      <Button onClick={() => void signOut()}>Sign out</Button>
    </div>
  )
  const invalidRecruiter = role === "recruiter" && account?.role !== "recruiter"
  if (invalidRecruiter || (account && account.status !== "active"))
    return (
      <div className="page">
        <div className="container" style={{ maxWidth: 560 }}>
          <Notice tone="error" title={invalidRecruiter ? "Recruiter access could not be verified" : "This account is suspended"}>
            <p>Contact HI Skill if you think this is a mistake.</p>
          </Notice>
          <Button variant="outline" onClick={() => signOut()} style={{ marginTop: 16 }}>
            Sign out
          </Button>
        </div>
      </div>
    )
  return <>{children}</>
}

export function Portal({ role, nav }: { role: Role; nav: NavItem[] }) {
  const { account, session, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    setOpen(false)
    document.getElementById("main")?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [location.pathname])

  const name = account?.display_name || session?.user.user_metadata?.display_name || session?.user.email
  const rail = (
    <aside className="rail" aria-label={`${portalName[role]} navigation`}>
      <div className="rail-brand">
        <Logo to={homeFor(role)} />
        <span className="portal-name">{portalName[role]}</span>
      </div>
      <nav>
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <item.icon aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="rail-foot">
        <div className="who">
          <span className="avatar" aria-hidden>
            {initials(name)}
          </span>
          <span className="who-name">{name}</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          style={{ justifyContent: "flex-start" }}
          onClick={async () => {
            await signOut()
            navigate(role === "student" ? "/" : signInPath[role], { replace: true })
          }}
        >
          <LogOut aria-hidden /> Sign out
        </Button>
      </div>
    </aside>
  )

  return (
    <div className="portal" data-open={open}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {rail}
      {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden />}
      <div>
        <div className="portal-top">
          <Logo to={homeFor(role)} />
          <Button
            variant="ghost"
            size="icon"
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
        <main id="main" tabIndex={-1} className="portal-main">
          {import.meta.env.DEV && import.meta.env.VITE_RECRUITER_DEMO && <Notice>Local demo - Sample data only</Notice>}
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function StatTile({
  label,
  value,
  detail,
  to,
}: {
  label: string
  value: ReactNode
  detail?: ReactNode
  to?: string
}) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {detail && <span className="stat-detail">{detail}</span>}
    </>
  )
  return to ? (
    <Link to={to} className="stat">
      {body}
    </Link>
  ) : (
    <div className="stat">{body}</div>
  )
}
