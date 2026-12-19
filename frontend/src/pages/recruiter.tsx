import { useState, type FormEvent, type ReactNode } from "react"
import { Navigate } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Building2, House } from "lucide-react"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { date } from "@/lib/format"
import type { NavItem } from "@/pages/portal"
import { StatTile } from "@/pages/portal"
import { gap, LoadError, Loading, Notice, PageHead, State, Submit, TextArea, TextField } from "@/ui"

export const recruiterNav: NavItem[] = [
  { to: "/recruiter", label: "Overview", icon: House, end: true },
  { to: "/recruiter/company", label: "Company", icon: Building2 },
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
  if (session && !session.user.user_metadata?.password_set)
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

export function RecruiterHome() {
  const me = useRecruiter()
  const counts = useQuery({
    queryKey: ["recruiter-counts", me.data?.company_id],
    enabled: Boolean(me.data),
    queryFn: async () => {
      const [jobs, applications] = await Promise.all([
        supabase.from("jobs").select("id, status"),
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
    return (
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
