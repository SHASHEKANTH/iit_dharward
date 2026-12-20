import { useState, type FormEvent, type ReactNode } from "react"
import { Link, Navigate } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Briefcase, Building2, GitCompareArrows, House, KeyRound, UsersRound } from "lucide-react"
import { ensureGoogleEnabled, explain, recruiterExchange, supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { GoogleDisabled, startGoogle } from "@/lib/recruiterGoogle"
import { recruiterDestination } from "@/lib/recruiterAuth"
import { useAuth } from "@/lib/auth"
import { date } from "@/lib/format"
import { jobState, verificationGaps } from "@/lib/jobs"
import { removeLogo, uploadLogo, useLogoUrl } from "@/lib/logos"
import type { NavItem } from "@/pages/portal"
import { StatTile } from "@/pages/portal"
import { gap, LoadError, Loading, Notice, PageHead, State, Submit, TextArea, TextField } from "@/ui"

export const recruiterNav: NavItem[] = [
  { to: "/recruiter", label: "Overview", icon: House, end: true },
  { to: "/recruiter/jobs", label: "Jobs", icon: Briefcase },
  { to: "/recruiter/candidates", label: "Applicants", icon: UsersRound },
  { to: "/recruiter/compare", label: "Compare", icon: GitCompareArrows },
  { to: "/recruiter/company", label: "Company", icon: Building2 },
  { to: "/recruiter/set-password", label: "Change password", icon: KeyRound },
]

export function useRecruiter() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["recruiter-self", session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recruiter_profiles")
        .select("full_name, job_title, company_id, companies(*)")
        .maybeSingle()
      if (error) throw new Error(explain(error))
      return data
    },
  })
}

/** Recruiters must replace the one-time password before using the portal. */
export function RequirePasswordSet({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  if (session && recruiterDestination(session.user) !== "/recruiter")
    return <Navigate to="/recruiter/set-password" replace />
  return <>{children}</>
}

function CompanyStatus({ status }: { status: string }) {
  return (
    <State tone={status === "verified" ? "teal" : status === "suspended" ? "plain" : "line"}>
      {status === "verified" ? "Verified by HI Skill" : status === "suspended" ? "Suspended" : "Check in progress"}
    </State>
  )
}

function GoogleConnection() {
  const { session } = useAuth()
  const approval = useQuery({
    queryKey: ["google-approval", session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("recruiter_accounts").select("google_email")
        .eq("user_id", session!.user.id).single()
      if (error) throw error
      return data.google_email
    },
  })
  const connect = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.auth.getUser()
      if (error || data.user.id !== session?.user.id || data.user.app_metadata.role !== "recruiter")
        throw new Error("Sign in again.")
      await ensureGoogleEnabled()
      await startGoogle(supabase, recruiterExchange, data.user.id)
    },
  })
  if (!approval.data || !session) return null
  const linked = session.user.identities?.some(i => i.provider === "google" &&
    i.identity_data?.email?.toLowerCase() === approval.data)
  return (
    <div className="panel stack" style={gap(8)}>
      <div className="spread">
        <div>
          <strong>{linked ? "Google connected" : "Google sign-in"}</strong>
          <p className="small muted">{approval.data}</p>
        </div>
        {!linked && <Button disabled={connect.isPending} onClick={() => connect.mutate()}>Connect Google</Button>}
      </div>
      {connect.error && (
        <Notice tone="error">
          {connect.error instanceof GoogleDisabled
            ? "Google sign-in isn't switched on for HI Skill yet. Keep using your username and password."
            : "Could not connect Google. Check your approval with HI Skill."}
        </Notice>
      )}
    </div>
  )
}

export function RecruiterHome() {
  const { session } = useAuth()
  const me = useRecruiter()
  const counts = useQuery({
    queryKey: ["recruiter-counts", me.data?.company_id],
    enabled: Boolean(me.data?.companies),
    queryFn: async () => {
      const [jobs, applications] = await Promise.all([
        supabase.from("jobs").select("id, status, paused_at, published_at, closes_at").eq("company_id", me.data!.company_id),
        supabase.from("job_applications").select("id, stage"),
      ])
      if (jobs.error) throw new Error(explain(jobs.error))
      if (applications.error) throw new Error(explain(applications.error))
      return { jobs: jobs.data, applications: applications.data }
    },
  })

  if (me.isLoading) return <Loading />
  if (me.error) return <LoadError error={me.error} retry={() => me.refetch()} />
  if (!me.data)
    return session?.user.app_metadata?.self_registered === true ? (
      <RegisterCompany />
    ) : (
      <Notice tone="error" title="Your recruiter profile is incomplete">
        <p>Ask HI Skill to link your account to a company.</p>
      </Notice>
    )
  if (!me.data.companies) return <CompanyLocked />
  const company = me.data.companies
  const jobs = counts.data?.jobs ?? []
  const apps = counts.data?.applications ?? []
  const live = jobs.filter((j) => jobState(j) === "live").length

  return (
    <>
      <PageHead title={company?.name ?? "Overview"} intro={`Signed in as ${me.data.full_name}${me.data.job_title ? `, ${me.data.job_title}` : ""}.`} actions={company && <CompanyStatus status={company.status} />} />
      <div className="stack" style={gap(24)}>
        {company?.status === "verified" && <GoogleConnection />}
        {company?.status === "pending" && <VerificationNotice company={company} />}
        {company?.status === "suspended" && (
          <Notice tone="error" title="Your company is suspended">
            <p>Your jobs are hidden from students. Contact HI Skill to resolve this.</p>
          </Notice>
        )}
        {counts.isLoading ? (
          <Loading rows={1} />
        ) : counts.error ? (
          <LoadError error={counts.error} />
        ) : (
          <div className="stats">
            <StatTile label="Live jobs" value={live} detail={`${jobs.filter((j) => j.status === "draft").length} drafts`} />
            <StatTile label="Applicants" value={apps.length} detail={`${apps.filter((a) => a.stage === "applied").length} not yet reviewed`} />
            <StatTile label="Shortlisted" value={apps.filter((a) => a.stage === "shortlisted").length} />
            <StatTile label="In interview" value={apps.filter((a) => a.stage === "interview").length} />
          </div>
        )}
        <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
          <Button asChild><Link to="/recruiter/jobs/new">New job</Link></Button>
          <Button asChild variant="outline"><Link to="/recruiter/jobs">Manage jobs</Link></Button>
        </div>
        <Notice title="Evidence-based applicant review is available">
          <p>
            Open <Link className="link" to="/recruiter/candidates">Applicants</Link> to see claimed and verified skills for your
            jobs, review evidence and request more. Add required skills to a job in its editor.
          </p>
        </Notice>
      </div>
    </>
  )
}

type CompanyRow = NonNullable<NonNullable<ReturnType<typeof useRecruiter>["data"]>["companies"]>

/** Where the company is in HI Skill's check, and the reason when it was turned down. */
function VerificationNotice({ company }: { company: CompanyRow }) {
  const queryClient = useQueryClient()
  const gaps = verificationGaps(company)
  const request = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("request_company_verification")
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["recruiter-self"] }),
  })
  if (company.verification_requested_at)
    return (
      <Notice title="HI Skill is checking your company">
        <p>You asked on {date(company.verification_requested_at)}. You can draft jobs meanwhile; publishing opens once the check is done.</p>
      </Notice>
    )
  return (
    <Notice tone={company.review_note ? "error" : "info"} title={company.review_note ? "HI Skill couldn't verify your company yet" : "Ask HI Skill to check your company"}>
      {company.review_note && <p>Reason: {company.review_note}</p>}
      {gaps.length ? (
        <p>
          Add {gaps.join(", ").replace(/, ([^,]*)$/, " and $1")} to your <Link className="link" to="/recruiter/company">company profile</Link>, then ask for a check.
        </p>
      ) : (
        <p>Your profile is complete. HI Skill checks the company is real before its jobs reach students.</p>
      )}
      {request.error && <p className="small">{request.error.message}</p>}
      <Button size="sm" style={{ marginTop: 10 }} disabled={gaps.length > 0 || request.isPending} onClick={() => request.mutate()}>
        {company.review_note ? "Ask for another check" : "Ask for a check"}
      </Button>
    </Notice>
  )
}

function CompanyLogo({ company }: { company: CompanyRow }) {
  const queryClient = useQueryClient()
  const logo = useLogoUrl(company.logo_path)
  const change = useMutation({
    mutationFn: async (file: File | null) => {
      if (file) await uploadLogo(company.id, file, company.logo_path)
      else if (company.logo_path) await removeLogo(company.id, company.logo_path)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-self"] })
      queryClient.invalidateQueries({ queryKey: ["company-logo"] })
    },
  })
  return (
    <section className="panel stack" style={gap(12)}>
      <h2>Logo</h2>
      {company.logo_path && logo.data ? (
        <img src={logo.data} alt={`${company.name} logo`} style={{ maxWidth: 160, maxHeight: 96, objectFit: "contain" }} />
      ) : company.logo_path && logo.isLoading ? (
        <Loading rows={1} />
      ) : company.logo_path ? (
        <p className="small muted">The logo couldn't be shown right now.</p>
      ) : (
        <p className="small muted">No logo yet. Students see your company name instead.</p>
      )}
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
        <label>
          <Button asChild variant="outline" size="sm" disabled={change.isPending}>
            <span>{company.logo_path ? "Replace logo" : "Upload logo"}</span>
          </Button>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={change.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (file) change.mutate(file)
            }}
          />
        </label>
        {company.logo_path && (
          <Button size="sm" variant="ghost" disabled={change.isPending} onClick={() => change.mutate(null)}>
            Remove
          </Button>
        )}
      </div>
      <p className="small muted">PNG, JPG or WebP, up to 1 MB. Only shown publicly once HI Skill has verified your company.</p>
    </section>
  )
}

/** A suspended company's employers can't open company data, but can read why. */
function CompanyLocked() {
  const status = useQuery({
    queryKey: ["employer-company-status"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("employer_company_status")
      if (error) throw new Error(explain(error))
      return data[0] ?? null
    },
  })
  if (status.isLoading) return <Loading />
  if (status.error) return <LoadError error={status.error} retry={() => status.refetch()} />
  return (
    <>
      <PageHead title={status.data?.company_name ?? "Company"} actions={status.data && <CompanyStatus status={status.data.status} />} />
      {status.data?.status === "suspended" ? (
        <Notice tone="error" title="Your company is suspended">
          {status.data.review_note && <p>Reason: {status.data.review_note}</p>}
          <p>Your jobs are hidden from students and company tools are locked. <Link className="link" to="/contact">Contact HI Skill</Link> to resolve this.</p>
        </Notice>
      ) : (
        <Notice tone="error" title="Your company can't be opened">
          <p>Sign out and sign in again. If this keeps happening, contact HI Skill.</p>
        </Notice>
      )}
    </>
  )
}

/** A self-registered employer adds the company once; it starts pending until HI Skill checks it. */
function RegisterCompany() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const meta = session?.user.user_metadata ?? {}
  const register = useMutation({
    mutationFn: async (values: { company: string; name: string; title: string; website: string; location: string; description: string }) => {
      const { error } = await supabase.rpc("register_employer_company", {
        p_company: values.company,
        p_full_name: values.name,
        p_job_title: values.title || null,
        p_website: values.website || null,
        p_location: values.location || null,
        p_description: values.description || null,
      })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["recruiter-self"] }),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (key: string) => String(form.get(key) ?? "").trim()
    register.mutate({
      company: text("company"), name: text("name"), title: text("title"),
      website: text("website"), location: text("location"), description: text("description"),
    })
  }

  return (
    <>
      <PageHead title="Register your company" intro="Students see these details on every job you publish. HI Skill checks the company before any job goes live." />
      <div className="grid-2">
        <form className="panel form" onSubmit={submit}>
          {register.error && <Notice tone="error">{register.error.message}</Notice>}
          <TextField label="Company name" name="company" defaultValue={String(meta.company_name ?? "")} required minLength={2} maxLength={120} hint="The registered name. Only HI Skill can change it later." />
          <TextField label="Your full name" name="name" defaultValue={String(meta.display_name ?? "")} required maxLength={120} />
          <TextField label="Your job title" name="title" defaultValue={String(meta.job_title ?? "")} maxLength={120} optional />
          <TextField label="Website" name="website" maxLength={300} optional placeholder="https://" hint="Helps HI Skill check the company faster." />
          <TextField label="Location" name="location" maxLength={120} optional placeholder="For example: Hubballi, Karnataka" />
          <TextArea label="About the company" name="description" maxLength={2000} rows={5} optional />
          <div>
            <Submit pending={register.isPending}>Register company</Submit>
          </div>
        </form>
        <aside className="panel stack" style={gap(12)}>
          <h2>What happens next</h2>
          <p className="muted">Your company starts as "check in progress". You can edit the profile and draft jobs straight away.</p>
          <p className="muted">Jobs reach students only after HI Skill verifies the company. You see a student's details only when they apply to one of your jobs.</p>
        </aside>
      </div>
    </>
  )
}

export function RecruiterCompany() {
  const me = useRecruiter()
  const queryClient = useQueryClient()
  const [saved, setSaved] = useState(false)
  const save = useMutation({
    mutationFn: async (values: { description: string; location: string; website: string }) => {
      const { error } = await supabase
        .from("companies")
        .update({
          description: values.description || null,
          location: values.location || null,
          website: values.website || null,
        })
        .eq("id", me.data!.company_id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      setSaved(true)
      queryClient.invalidateQueries({ queryKey: ["recruiter-self"] })
    },
  })

  if (me.isLoading) return <Loading />
  if (me.error || !me.data?.companies) return <LoadError error={me.error ?? "No company is linked to your account."} />
  const company = me.data.companies

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaved(false)
    const form = new FormData(event.currentTarget)
    save.mutate({
      description: String(form.get("description")).trim(),
      location: String(form.get("location")).trim(),
      website: String(form.get("website")).trim(),
    })
  }

  return (
    <>
      <PageHead title="Company profile" intro="Students see this on every job you publish." actions={<CompanyStatus status={company.status} />} />
      {company.status === "pending" && <div style={{ marginBottom: 16 }}><VerificationNotice company={company} /></div>}
      <div className="grid-2">
        <form className="panel form" onSubmit={submit}>
          {save.error && <Notice tone="error">{save.error.message}</Notice>}
          {saved && <Notice tone="success">Company profile saved.</Notice>}
          <TextField label="Company name" value={company.name} readOnly disabled hint="Only HI Skill can change the registered name." />
          <TextField label="Location" name="location" defaultValue={company.location ?? ""} maxLength={120} optional placeholder="For example: Hubballi, Karnataka" />
          <TextField label="Website" name="website" type="url" defaultValue={company.website ?? ""} maxLength={300} optional placeholder="https://" pattern="https?://.+" />
          <TextArea label="About the company" name="description" defaultValue={company.description ?? ""} maxLength={2000} rows={6} optional hint="What you do, who you hire and what working with you is like." />
          <div>
            <Submit pending={save.isPending}>Save company profile</Submit>
          </div>
        </form>
        <aside className="stack" style={gap(16)}>
          <CompanyLogo company={company} />
          <section className="panel">
          <dl className="facts">
            <dt>Status</dt>
            <dd>
              <CompanyStatus status={company.status} />
            </dd>
            {company.verified_at && (
              <>
                <dt>Verified</dt>
                <dd>{date(company.verified_at)}</dd>
              </>
            )}
            <dt>Added</dt>
            <dd>{date(company.created_at)}</dd>
            {company.reviewed_at && company.review_note && (
              <>
                <dt>HI Skill's note</dt>
                <dd>{company.review_note}</dd>
              </>
            )}
          </dl>
          </section>
        </aside>
      </div>
    </>
  )
}
