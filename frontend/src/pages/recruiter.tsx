import { useState, type FormEvent, type ReactNode } from "react"
import { Navigate } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Building2, House, KeyRound } from "lucide-react"
import { ensureGoogleEnabled, explain, recruiterExchange, supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { GoogleDisabled, startGoogle } from "@/lib/recruiterGoogle"
import { recruiterDestination } from "@/lib/recruiterAuth"
import { useAuth } from "@/lib/auth"
import { date } from "@/lib/format"
import type { NavItem } from "@/pages/portal"
import { StatTile } from "@/pages/portal"
import { gap, LoadError, Loading, Notice, PageHead, State, Submit, TextArea, TextField } from "@/ui"

export const recruiterNav: NavItem[] = [
  { to: "/recruiter", label: "Overview", icon: House, end: true },
  { to: "/recruiter/company", label: "Company", icon: Building2 },
  { to: "/recruiter/set-password", label: "Change password", icon: KeyRound },
]

function useRecruiter() {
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
    enabled: Boolean(me.data),
    queryFn: async () => {
      const [jobs, applications] = await Promise.all([
        supabase.from("jobs").select("id, status").eq("company_id", me.data!.company_id),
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
  const company = me.data.companies
  const jobs = counts.data?.jobs ?? []
  const apps = counts.data?.applications ?? []

  return (
    <>
      <PageHead title={company?.name ?? "Overview"} intro={`Signed in as ${me.data.full_name}${me.data.job_title ? `, ${me.data.job_title}` : ""}.`} actions={company && <CompanyStatus status={company.status} />} />
      <div className="stack" style={gap(24)}>
        {company?.status === "verified" && <GoogleConnection />}
        {company?.status === "pending" && (
          <Notice title="HI Skill is checking your company">
            <p>You can complete your company profile now. Publishing jobs opens once the check is done.</p>
          </Notice>
        )}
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
            <StatTile label="Published jobs" value={jobs.filter((j) => j.status === "confirmed").length} detail={`${jobs.filter((j) => j.status === "draft").length} drafts`} />
            <StatTile label="Applicants" value={apps.length} detail={`${apps.filter((a) => a.stage === "applied").length} not yet reviewed`} />
            <StatTile label="Shortlisted" value={apps.filter((a) => a.stage === "shortlisted").length} />
            <StatTile label="In interview" value={apps.filter((a) => a.stage === "interview").length} />
          </div>
        )}
        <Notice title="Job posting and applicant review are the next release">
          <p>Your company profile is ready to edit today. Creating jobs, reviewing applicants and candidate search follow in the recruitment milestone.</p>
        </Notice>
      </div>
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
        <aside className="panel">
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
          </dl>
        </aside>
      </div>
    </>
  )
}
