import { useState, type ReactNode } from "react"
import {
  House,
  Folder,
  ClipboardList,
  ChartNoAxesColumn,
  BriefcaseBusiness,
  Files,
  ShieldCheck,
  LogOut,
  Users,
  BookMarked,
  Building2,
  Menu,
  X,
  UserRoundCog,
  ScrollText,
  Mail,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Logo, Language } from "./shared"
import { cn } from "./lib/utils"
import { useDemo } from "./demo"
type Entry = [string, string, LucideIcon]
const links: Record<string, Entry[]> = {
  student: [
    ["home", "Home", House],
    ["projects", "Projects", Folder],
    ["assessments", "Assessments", ClipboardList],
    ["reports/python", "Reports", ChartNoAxesColumn],
    ["jobs", "Jobs", BriefcaseBusiness],
    ["applications", "Applications", Files],
  ],
  recruiter: [
    ["overview", "Overview", House],
    ["jobs", "Jobs", BriefcaseBusiness],
    ["candidates", "Candidates", Users],
    ["shortlists", "Shortlists", BookMarked],
    ["applications", "Applications", Files],
    ["company", "Company", Building2],
  ],
  admin: [
    ["overview", "Overview", House],
    ["accounts", "Recruiter accounts", UserRoundCog],
    ["jobs", "Jobs", BriefcaseBusiness],
    ["reviews", "Report reviews", ChartNoAxesColumn],
    ["support", "Support inbox", Mail],
    ["log", "Audit log", ScrollText],
  ],
}
export function Workspace({
  role,
  page,
  children,
}: {
  role: string
  page: string
  children: ReactNode
}) {
  const { state } = useDemo()
  const [open, setOpen] = useState(false)
  const entries = links[role]
  const active = entries.find(([path]) => path.split("/")[0] === page)
  const name = role === "student" ? state.name : role === "recruiter" ? "Kaveri Systems" : "Admin demo"
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s.charAt(0))
    .join("")
    .toUpperCase()
  return (
    <div className="workspace">
      <aside
        className="rail"
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            setOpen(false)
            e.currentTarget.querySelector<HTMLButtonElement>(".mobile-menu")?.focus()
          }
        }}
      >
        <div className="spread">
          <Logo />
          <Button
            className="mobile-menu"
            variant="outline"
            aria-controls="workspace-menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />} Menu
          </Button>
        </div>
        <nav
          className={cn("portal-nav", open && "open")}
          id="workspace-menu"
          aria-label={role + " menu"}
          onClick={() => setOpen(false)}
        >
          {entries.map(([path, label, Icon]) => (
            <a
              key={path}
              href={"#/" + role + "/" + path}
              aria-current={active?.[0] === path ? "page" : undefined}
            >
              <Icon />
              {label}
            </a>
          ))}
          <div className="rail-base">
            {role === "student" && (
              <a href="#/student/privacy" aria-current={page === "privacy" ? "page" : undefined}>
                <ShieldCheck />
                Privacy
              </a>
            )}
            <a href="#/">
              <LogOut />
              Sign out
            </a>
          </div>
        </nav>
      </aside>
      <div>
        <header className="portal-head spread">
          <div className="crumb">
            {active?.[1] || "Account"}
            <span>/</span>
            <strong>
              {page === "reports"
                ? "Library loans"
                : role === "student"
                  ? "Student demo"
                  : role === "admin"
                    ? "Admin demo"
                    : "Recruiter demo"}
            </strong>
          </div>
          <div className="actions">
            {role === "student" && <Language />}
            <a
              href={
                role === "student"
                  ? "#/student/profile"
                  : role === "recruiter"
                    ? "#/recruiter/company"
                    : "#/admin/overview"
              }
              aria-label={name + " profile"}
              title={name}
              className="avatar"
            >
              {initials}
            </a>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="portal-body enter">
          {children}
        </main>
      </div>
    </div>
  )
}
