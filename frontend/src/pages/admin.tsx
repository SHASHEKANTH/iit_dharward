import { ClipboardList, FileCheck2, ListTodo } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Building2, Copy, House, Inbox, Route, ScrollText, UserRoundCog } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { api } from "@/lib/api"
import { explain, supabase } from "@/lib/supabase"
import { date, dateTime } from "@/lib/format"
import type { Tables } from "@/lib/database.types"
import type { NavItem } from "@/pages/portal"
import { StatTile } from "@/pages/portal"
import {
  Empty,
  gap,
  LoadError,
  Loading,
  Notice,
  PageHead,
  SelectField,
  State,
  Submit,
  TextArea,
  TextField,
} from "@/ui"

export const adminNav: NavItem[] = [
  { to: "/admin", label: "Overview", icon: House, end: true },
  { to: "/admin/assessments", label: "Assessments", icon: ClipboardList },
  { to: "/admin/practical", label: "Practical tasks", icon: ListTodo },
  { to: "/admin/reviews", label: "Reviews and appeals", icon: FileCheck2 },
  { to: "/admin/roles", label: "Career roles", icon: Route },
  { to: "/admin/companies", label: "Companies", icon: Building2 },
  { to: "/admin/recruiters", label: "Recruiters", icon: UserRoundCog },
  { to: "/admin/support", label: "Support inbox", icon: Inbox },
  { to: "/admin/audit", label: "Audit log", icon: ScrollText },
]

async function count(build: () => PromiseLike<{ count: number | null; error: unknown }>) {
  const { count, error } = await build()
  if (error) throw new Error(explain(error))
  return count ?? 0
}

/* --------------------------------------------------------------- overview */

export function AdminHome() {
  const stats = useQuery({
    queryKey: ["admin-stats"],
    queryFn: async () => {
      const head = { count: "exact" as const, head: true }
      const [students, recruiters, verified, pending, live, applications, support] = await Promise.all([
        count(() => supabase.from("users").select("id", head).eq("role", "student")),
        count(() => supabase.from("users").select("id", head).eq("role", "recruiter")),
        count(() => supabase.from("companies").select("id", head).eq("status", "verified")),
        count(() => supabase.from("companies").select("id", head).eq("status", "pending")),
        count(() => supabase.from("jobs").select("id", head).eq("status", "confirmed")),
        count(() => supabase.from("job_applications").select("id", head)),
        count(() => supabase.from("support_messages").select("id", head).eq("status", "open")),
      ])
      return { students, recruiters, verified, pending, live, applications, support }
    },
  })
  return (
    <>
      <PageHead title="Overview" intro="Live counts from the HI Skill database." />
      {stats.isLoading ? (
        <Loading rows={2} />
      ) : stats.error ? (
        <LoadError error={stats.error} retry={() => stats.refetch()} />
      ) : (
        <div className="stack" style={gap(24)}>
          <div className="stats">
            <StatTile label="Students" value={stats.data!.students} />
            <StatTile label="Recruiter accounts" value={stats.data!.recruiters} to="/admin/recruiters" />
            <StatTile label="Verified companies" value={stats.data!.verified} detail={`${stats.data!.pending} waiting for a check`} to="/admin/companies" />
            <StatTile label="Published jobs" value={stats.data!.live} />
            <StatTile label="Applications" value={stats.data!.applications} />
            <StatTile label="Open support messages" value={stats.data!.support} to="/admin/support" />
          </div>
          <RecentAudit />
        </div>
      )}
    </>
  )
}

function RecentAudit() {
  const audit = useAudit(0, 8)
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Recent activity</h2>
      </div>
      {audit.isLoading ? <Loading rows={2} /> : audit.error ? <LoadError error={audit.error} /> : <AuditTable rows={audit.data!.rows} />}
    </section>
  )
}

/* -------------------------------------------------------------- companies */

type Decision = "verify" | "reject" | "suspend" | "reinstate"
const decisionText: Record<Decision, { button: string; title: string; detail: string; needsReason: boolean }> = {
  verify: { button: "Verify", title: "Verify", detail: "Its jobs can then be published to students.", needsReason: false },
  reject: { button: "Reject", title: "Reject the check for", detail: "The employer sees your reason and can fix their profile and ask again.", needsReason: true },
  suspend: { button: "Suspend", title: "Suspend", detail: "Its jobs disappear from the job board and its staff are locked out. They see your reason.", needsReason: true },
  reinstate: { button: "Reinstate", title: "Reinstate", detail: "Its staff get access back and its live jobs return to the job board.", needsReason: false },
}

function companyActions(c: { status: string; verification_requested_at: string | null }): Decision[] {
  if (c.status === "pending") return ["verify", "reject"]
  if (c.status === "suspended") return ["reinstate"]
  return ["suspend"]
}

export function AdminCompanies() {
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [deciding, setDeciding] = useState<{ id: string; name: string; decision: Decision } | null>(null)
  const companies = useQuery({
    queryKey: ["admin-companies"],
    queryFn: async () => {
      const { data, error } = await supabase.from("companies").select("*").order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      // Requests waiting for a check first, oldest request first.
      return [...data].sort((a, b) =>
        (a.verification_requested_at ? 0 : 1) - (b.verification_requested_at ? 0 : 1)
        || (a.verification_requested_at ?? "").localeCompare(b.verification_requested_at ?? ""))
    },
  })
  const review = useMutation({
    mutationFn: async ({ id, decision, reason }: { id: string; decision: Decision; reason: string }) => {
      const { error } = await supabase.rpc("admin_review_company", { p_company: id, p_decision: decision, p_reason: reason || null })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      setDeciding(null)
      queryClient.invalidateQueries({ queryKey: ["admin-companies"] })
    },
  })

  return (
    <>
      <PageHead
        title="Companies"
        intro="Check each employer is real before verifying it. Only verified companies can publish jobs."
        actions={<Button onClick={() => setAdding(true)}>Add company</Button>}
      />
      <section className="panel">
        {companies.isLoading ? (
          <Loading />
        ) : companies.error ? (
          <LoadError error={companies.error} retry={() => companies.refetch()} />
        ) : !companies.data!.length ? (
          <Empty title="No companies yet" action={<Button onClick={() => setAdding(true)}>Add the first company</Button>}>
            Employers can register themselves, or you can add one and create recruiter accounts for its staff.
          </Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Status</th>
                <th>Added</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {companies.data!.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className="table-title">{c.name}</span>
                    <p className="muted small">{[c.location, c.website].filter(Boolean).join(", ") || "No details yet"}</p>
                    {c.description && <p className="small">{c.description.slice(0, 200)}{c.description.length > 200 ? "…" : ""}</p>}
                    {c.review_note && <p className="small muted">Last note: {c.review_note}</p>}
                  </td>
                  <td data-label="Status">
                    <State tone={c.status === "verified" ? "teal" : c.status === "suspended" ? "plain" : "line"}>
                      {c.status === "verified" ? "Verified" : c.status === "suspended" ? "Suspended"
                        : c.verification_requested_at ? "Check requested" : c.review_note ? "Returned to employer" : "Not yet requested"}
                    </State>
                    {c.verification_requested_at && <p className="small muted">Asked {date(c.verification_requested_at)}</p>}
                  </td>
                  <td data-label="Added">{date(c.created_at)}</td>
                  <td>
                    <div className="row" style={{ justifyContent: "flex-end", ...gap(8) }}>
                      {companyActions(c).map((decision) => (
                        <Button
                          key={decision}
                          size="sm"
                          variant={decision === "verify" || decision === "reinstate" ? "default" : "outline"}
                          onClick={() => { review.reset(); setDeciding({ id: c.id, name: c.name, decision }) }}
                        >
                          {decisionText[decision].button}
                        </Button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <ReviewCompany
        target={deciding}
        pending={review.isPending}
        error={review.error?.message}
        onClose={() => setDeciding(null)}
        onConfirm={(reason) => deciding && review.mutate({ id: deciding.id, decision: deciding.decision, reason })}
      />
      <AddCompany open={adding} onOpenChange={setAdding} />
    </>
  )
}

function ReviewCompany({ target, pending, error, onClose, onConfirm }: {
  target: { name: string; decision: Decision } | null
  pending: boolean
  error?: string
  onClose: () => void
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState("")
  const text = target ? decisionText[target.decision] : null
  return (
    <Dialog open={Boolean(target)} onOpenChange={(o) => { if (!o) { setReason(""); onClose() } }}>
      <DialogContent>
        {target && text && (
          <>
            <DialogHeader>
              <DialogTitle>{text.title} {target.name}?</DialogTitle>
              <DialogDescription>{text.detail}</DialogDescription>
            </DialogHeader>
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault()
                onConfirm(reason.trim())
              }}
            >
              {error && <Notice tone="error">{error}</Notice>}
              <TextArea
                label={text.needsReason ? "Reason for the employer" : "Note for the employer"}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                rows={3}
                optional={!text.needsReason}
                required={text.needsReason}
                minLength={text.needsReason ? 5 : undefined}
                hint="The employer sees this. It's also kept in the audit log."
              />
              <div className="row" style={gap(8)}>
                <Submit pending={pending}>{text.button}</Submit>
                <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function AddCompany({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const queryClient = useQueryClient()
  const add = useMutation({
    mutationFn: async (form: FormData) => {
      const value = (k: string) => String(form.get(k) ?? "").trim() || null
      const { error } = await supabase.from("companies").insert({
        name: value("name")!,
        website: value("website"),
        location: value("location"),
        description: value("description"),
      })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-companies"] })
      onOpenChange(false)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a company</DialogTitle>
          <DialogDescription>It starts as "waiting for check". Mark it verified once you have confirmed it.</DialogDescription>
        </DialogHeader>
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault()
            add.mutate(new FormData(e.currentTarget))
          }}
        >
          {add.error && <Notice tone="error">{add.error.message}</Notice>}
          <TextField label="Registered name" name="name" required minLength={2} maxLength={120} />
          <TextField label="Website" name="website" type="url" optional placeholder="https://" pattern="https?://.+" />
          <TextField label="Location" name="location" optional maxLength={120} />
          <TextArea label="Description" name="description" optional maxLength={2000} rows={3} />
          <div className="row">
            <Submit pending={add.isPending}>Add company</Submit>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------- recruiters */

type RecruiterRow = {
  google_email: string | null
  user_id: string
  username: string
  created_at: string
  status: Tables<"users">["status"] | undefined
  full_name: string | undefined
  job_title: string | null | undefined
  company: string | undefined
}

export function AdminRecruiters() {
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [secret, setSecret] = useState<{ username: string; code: string; reset: boolean } | null>(null)
  const [editingGoogle, setEditingGoogle] = useState<RecruiterRow | null>(null)
  const [suspending, setSuspending] = useState<RecruiterRow | null>(null)

  const recruiters = useQuery({
    queryKey: ["admin-recruiters"],
    queryFn: async (): Promise<RecruiterRow[]> => {
      const [accounts, profiles] = await Promise.all([
        supabase
          .from("recruiter_accounts")
          .select("user_id, username, google_email, created_at, users!recruiter_accounts_user_id_fkey(status)")
          .order("created_at", { ascending: false }),
        supabase.from("recruiter_profiles").select("user_id, full_name, job_title, companies(name)"),
      ])
      if (accounts.error) throw new Error(explain(accounts.error))
      if (profiles.error) throw new Error(explain(profiles.error))
      const byUser = new Map(profiles.data.map((p) => [p.user_id, p]))
      return accounts.data.map((a) => {
        const p = byUser.get(a.user_id)
        return {
          user_id: a.user_id,
          username: a.username,
          google_email: a.google_email,
          created_at: a.created_at,
          status: a.users?.status,
          full_name: p?.full_name,
          job_title: p?.job_title,
          company: p?.companies?.name,
        }
      })
    },
  })

  const reset = useMutation({
    gcTime: 0,
    mutationFn: (row: RecruiterRow) =>
      api<{ setup_code: string }>(`/admin/recruiters/${row.user_id}/reset-password`, { method: "POST" }),
    onSuccess: (data, row) => {
      setSecret({ username: row.username, code: data.setup_code, reset: true })
      reset.reset()
    },
  })
  const reactivate = useMutation({
    mutationFn: (row: RecruiterRow) =>
      api(`/admin/users/${row.user_id}/status`, {
        method: "POST",
        body: JSON.stringify({ status: "active", reason: "Reinstated by an administrator" }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-recruiters"] }),
  })
  const actionError = reset.error ?? reactivate.error

  return (
    <>
      <PageHead
        title="Recruiter accounts"
        intro="Create accounts for staff of verified companies. Give each recruiter a single-use code to choose their own password."
        actions={<Button onClick={() => setCreating(true)}>Create recruiter</Button>}
      />
      {actionError && <Notice tone="error">{actionError.message}</Notice>}
      <section className="panel">
        {recruiters.isLoading ? (
          <Loading />
        ) : recruiters.error ? (
          <LoadError error={recruiters.error} retry={() => recruiters.refetch()} />
        ) : !recruiters.data!.length ? (
          <Empty title="No recruiter accounts yet" action={<Button onClick={() => setCreating(true)}>Create the first recruiter</Button>}>
            Add and verify a company first, then create an account for someone who hires there.
          </Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Recruiter</th>
                <th>Company</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {recruiters.data!.map((r) => (
                <tr key={r.user_id}>
                  <td>
                    <span className="table-title">{r.full_name}</span>
                    <p className="muted small mono">{r.username}</p>
                    {r.google_email && <p className="muted small">{r.google_email}</p>}
                  </td>
                  <td data-label="Company">
                    {r.company}
                    {r.job_title && <p className="muted small">{r.job_title}</p>}
                  </td>
                  <td data-label="Status">
                    <State tone={r.status === "active" ? "teal" : "plain"}>{r.status === "active" ? "Active" : "Suspended"}</State>
                  </td>
                  <td>
                    <div className="row" style={{ justifyContent: "flex-end", ...gap(8) }}>
                      <Button size="sm" variant="outline" onClick={() => setEditingGoogle(r)}>
                        Google email
                      </Button>
                      <Button size="sm" variant="outline" disabled={reset.isPending} onClick={() => window.confirm(`Issue a single-use code for ${r.username}? Their password stays valid until replaced.`) && reset.mutate(r)}>
                        Reset password
                      </Button>
                      {r.status === "active" ? (
                        <Button size="sm" variant="outline" onClick={() => setSuspending(r)}>
                          Suspend
                        </Button>
                      ) : (
                        <Button size="sm" disabled={reactivate.isPending} onClick={() => reactivate.mutate(r)}>
                          Reactivate
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {editingGoogle && <GoogleApproval row={editingGoogle} close={() => setEditingGoogle(null)} />}
      <CreateRecruiter
        open={creating}
        onOpenChange={setCreating}
        onCreated={(username, code) => setSecret({ username, code, reset: false })}
      />
      <SuspendDialog row={suspending} onClose={() => setSuspending(null)} />
      <Dialog open={Boolean(secret)} onOpenChange={(v) => !v && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{secret?.reset ? "New recovery code" : "Recruiter account created"}</DialogTitle>
            <DialogDescription>
              Verify the recipient and send these details privately. The code expires and grants access to this account. It can only be used once.
            </DialogDescription>
          </DialogHeader>
          <dl className="facts">
            <dt>Username</dt>
            <dd className="mono">{secret?.username}</dd>
            <dt>Setup or reset code</dt>
            <dd>
              <code className="secret">{secret?.code}</code>
            </dd>
          </dl>
          <div className="row">
            <Button
              variant="outline"
              onClick={() => navigator.clipboard?.writeText(`Username: ${secret?.username}\nSingle-use code: ${secret?.code}\nChoose a password: ${window.location.origin}/recruiter/sign-in?setup=1`)}
            >
              <Copy aria-hidden /> Copy setup details
            </Button>
            <Button onClick={() => setSecret(null)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function GoogleApproval({ row, close }: { row: RecruiterRow; close: () => void }) {
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: async (email: string | null) => {
      const { error } = await supabase.from("recruiter_accounts")
        .update({ google_email: email }).eq("user_id", row.user_id).select("user_id").single()
      if (error) throw new Error(error.code === "23505"
        ? "That email is already associated with another account."
        : "Could not update Google access. Check your email entry and admin session.")
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["admin-recruiters"] })
      close()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Google access for {row.username}</DialogTitle>
          <DialogDescription>Verify ownership before approving. The recruiter connects this address from Overview after signing in with their password.</DialogDescription>
        </DialogHeader>
        <form className="form" onSubmit={(event) => {
          event.preventDefault()
          save.mutate(String(new FormData(event.currentTarget).get("email")).trim().toLowerCase())
        }}>
          <TextField label="Approved Google email" type="email" name="email" autoComplete="off"
            required maxLength={254} defaultValue={row.google_email ?? ""} />
          {save.error && <Notice tone="error">{save.error.message}</Notice>}
          <div className="row">
            <Submit pending={save.isPending}>Save approval</Submit>
            {row.google_email && <Button type="button" variant="outline" disabled={save.isPending}
              onClick={() => { if (window.confirm("Revoke Google access for this recruiter?")) save.mutate(null) }}>
              Revoke access
            </Button>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CreateRecruiter({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: (username: string, code: string) => void
}) {
  const queryClient = useQueryClient()
  const companies = useQuery({
    queryKey: ["admin-companies"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("companies").select("*").order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return data
    },
  })
  const usable = (companies.data ?? []).filter((c) => c.status === "verified")
  const create = useMutation({
    gcTime: 0,
    mutationFn: (form: FormData) =>
      api<{ username: string; setup_code: string }>("/admin/recruiters", {
        method: "POST",
        body: JSON.stringify({
          username: String(form.get("username")).trim().toLowerCase(),
          full_name: String(form.get("full_name")).trim(),
          job_title: String(form.get("job_title")).trim() || null,
          company_id: String(form.get("company_id")),
        }),
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["admin-recruiters"] })
      onOpenChange(false)
      onCreated(data.username, data.setup_code)
      create.reset()
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create a recruiter account</DialogTitle>
          <DialogDescription>The recruiter signs in with this username. There is no email sign-up for recruiters.</DialogDescription>
        </DialogHeader>
        {companies.isLoading ? (
          <Loading rows={2} />
        ) : !usable.length ? (
          <Notice title="Add a company first">
            <p>Every recruiter belongs to a company. Add one on the Companies page.</p>
          </Notice>
        ) : (
          <form
            className="form"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault()
              create.mutate(new FormData(e.currentTarget))
            }}
          >
            {create.error && <Notice tone="error">{create.error.message}</Notice>}
            <SelectField label="Company" name="company_id" required options={usable.map((c) => [c.id, c.name + (c.status === "pending" ? " (waiting for check)" : "")])} />
            <TextField label="Full name" name="full_name" required maxLength={120} />
            <TextField label="Job title" name="job_title" optional maxLength={120} placeholder="For example: Talent acquisition lead" />
            <TextField
              label="Username"
              name="username"
              required
              pattern="[a-z0-9][a-z0-9._\-]{2,39}"
              autoCapitalize="none"
              spellCheck={false}
              hint="3–40 lowercase letters, numbers, dots, dashes or underscores. For example: priya.hr"
            />
            <div className="row">
              <Submit pending={create.isPending}>Create account</Submit>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function SuspendDialog({ row, onClose }: { row: RecruiterRow | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const suspend = useMutation({
    mutationFn: (reason: string) =>
      api(`/admin/users/${row!.user_id}/status`, { method: "POST", body: JSON.stringify({ status: "suspended", reason }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-recruiters"] })
      onClose()
    },
  })
  return (
    <Dialog open={Boolean(row)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Suspend {row?.full_name}?</DialogTitle>
          <DialogDescription>They are signed out and can't sign in again until you reactivate the account. The reason goes in the audit log.</DialogDescription>
        </DialogHeader>
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault()
            suspend.mutate(String(new FormData(e.currentTarget).get("reason")).trim())
          }}
        >
          {suspend.error && <Notice tone="error">{suspend.error.message}</Notice>}
          <TextArea label="Reason" name="reason" required minLength={5} maxLength={500} rows={3} />
          <div className="row">
            <Submit pending={suspend.isPending}>Suspend account</Submit>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ---------------------------------------------------------------- support */

const topics: Record<string, string> = {
  account: "Account",
  jobs: "Recruiter account or job",
  report: "Skill record",
  assessment: "Assessments",
  privacy: "Privacy",
  other: "Other",
}

export function AdminSupport() {
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState("open")
  const messages = useQuery({
    queryKey: ["admin-support", filter],
    queryFn: async () => {
      let query = supabase.from("support_messages").select("*").order("created_at", { ascending: false }).limit(100)
      if (filter) query = query.eq("status", filter)
      const { data, error } = await query
      if (error) throw new Error(explain(error))
      return data
    },
  })
  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("support_messages").update({ status }).eq("id", id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-support"] }),
  })
  return (
    <>
      <PageHead title="Support inbox" intro="Messages sent through the public contact form. Reply by email." />
      <div className="row" style={{ marginBottom: 16 }}>
        <SelectField label="Show" value={filter} onChange={(e) => setFilter(e.target.value)} options={[["open", "Open"], ["answered", "Answered"], ["closed", "Closed"], ["", "All"]]} />
      </div>
      {setStatus.error && <Notice tone="error">{setStatus.error.message}</Notice>}
      {messages.isLoading ? (
        <Loading />
      ) : messages.error ? (
        <LoadError error={messages.error} retry={() => messages.refetch()} />
      ) : !messages.data!.length ? (
        <Empty title={filter === "open" ? "No open messages" : "No messages"}>New messages from the contact page appear here.</Empty>
      ) : (
        <div className="stack" style={gap(12)}>
          {messages.data!.map((m) => (
            <article key={m.id} className="panel stack" style={gap(10)}>
              <div className="spread">
                <div className="row" style={gap(10)}>
                  <State tone="line">{topics[m.topic] ?? m.topic}</State>
                  <span className="muted small">{dateTime(m.created_at)}</span>
                </div>
                <State tone={m.status === "open" ? "teal" : "plain"}>{m.status[0].toUpperCase() + m.status.slice(1)}</State>
              </div>
              <p style={{ whiteSpace: "pre-line" }}>{m.message}</p>
              <div className="row" style={gap(8)}>
                <Button asChild size="sm" variant="outline">
                  <a href={`mailto:${encodeURIComponent(m.reply_to)}?subject=${encodeURIComponent("Re: your message to HI Skill")}`}>Reply to {m.reply_to}</a>
                </Button>
                {m.status !== "answered" && (
                  <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: m.id, status: "answered" })}>
                    Mark answered
                  </Button>
                )}
                {m.status !== "closed" && (
                  <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: m.id, status: "closed" })}>
                    Close
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ audit */

const PAGE = 25

function useAudit(page: number, size = PAGE) {
  return useQuery({
    queryKey: ["admin-audit", page, size],
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("audit_logs")
        .select("*", { count: "exact" })
        .order("at", { ascending: false })
        .range(page * size, page * size + size - 1)
      if (error) throw new Error(explain(error))
      return { rows: data, total: count ?? 0 }
    },
  })
}

function AuditTable({ rows }: { rows: Tables<"audit_logs">[] }) {
  if (!rows.length) return <Empty title="No activity recorded yet">Administrator, recruiter and system changes appear here.</Empty>
  return (
    <table className="table">
      <thead>
        <tr>
          <th>When</th>
          <th>Who</th>
          <th>Action</th>
          <th>Reason</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td data-label="When" className="small">{dateTime(r.at)}</td>
            <td data-label="Who">{r.actor_role ?? "system"}</td>
            <td data-label="Action">
              <span className="mono">{r.action}</span>
              {r.after && typeof r.after === "object" && !Array.isArray(r.after) && (r.after.status || r.after.stage) && (
                <p className="muted small">→ {String(r.after.stage ?? r.after.status)}</p>
              )}
            </td>
            <td data-label="Reason" className="small muted" style={{ textAlign: "left" }}>
              {r.reason ?? ""}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function AdminAudit() {
  const [page, setPage] = useState(0)
  const audit = useAudit(page)
  const pages = Math.max(1, Math.ceil((audit.data?.total ?? 0) / PAGE))
  return (
    <>
      <PageHead title="Audit log" intro="Append-only. Entries can't be edited or deleted, even by administrators." />
      <section className="panel stack" style={gap(16)}>
        {audit.isLoading ? <Loading /> : audit.error ? <LoadError error={audit.error} retry={() => audit.refetch()} /> : <AuditTable rows={audit.data!.rows} />}
        {pages > 1 && (
          <div className="spread">
            <span className="muted small">
              Page {page + 1} of {pages}
            </span>
            <div className="row" style={gap(8)}>
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </section>
    </>
  )
}
