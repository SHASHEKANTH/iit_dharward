import { useState } from "react"
import { Link, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Building2, ExternalLink, MapPin } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { date, levelLabel, salary, stageLabel, workMode } from "@/lib/format"
import { today } from "@/lib/jobs"
import { useLogoUrl } from "@/lib/logos"
import { Empty, gap, LoadError, Loading, Notice, State, Submit, TextArea, useTitle } from "@/ui"

export function JobDetail() {
  const { id = "" } = useParams()
  const job = useQuery({
    queryKey: ["job", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("jobs")
        .select(
          "*, companies(name, location, website, description, logo_path), job_skills(min_level, requirement, skills(name, category))",
        )
        .eq("id", id)
        .maybeSingle()
      if (error) throw new Error(explain(error))
      return data
    },
  })
  useTitle(job.data?.title ?? "Job")

  return (
    <div className="page">
      <div className="container">
        <Link className="crumb" to="/jobs">
          ‹ All jobs
        </Link>
        {job.isLoading ? (
          <Loading />
        ) : job.error ? (
          <LoadError error={job.error} retry={() => job.refetch()} />
        ) : !job.data ? (
          <Empty
            title="This job isn't open"
            action={
              <Button asChild variant="outline">
                <Link to="/jobs">See open jobs</Link>
              </Button>
            }
          >
            It may have closed, or the link may be wrong.
          </Empty>
        ) : (
          <JobBody job={job.data} />
        )}
      </div>
    </div>
  )
}

type JobData = NonNullable<Awaited<ReturnType<typeof loadJobShape>>>
// Only used for its type: mirrors the select above.
async function loadJobShape() {
  const { data } = await supabase
    .from("jobs")
    .select(
      "*, companies(name, location, website, description, logo_path), job_skills(min_level, requirement, skills(name, category))",
    )
    .maybeSingle()
  return data
}

function JobBody({ job }: { job: JobData }) {
  const pay = salary(job.salary_min, job.salary_max)
  const required = job.job_skills.filter((s) => s.requirement === "required")
  const preferred = job.job_skills.filter((s) => s.requirement === "preferred")
  const open = job.status === "confirmed" && !job.paused_at && (!job.closes_at || job.closes_at >= today())
  const logo = useLogoUrl(job.companies?.logo_path)

  return (
    <div className="grid-2" style={{ marginTop: 8 }}>
      <article className="stack" style={gap(28)}>
        <header className="stack" style={gap(12)}>
          {logo.data && (
            <img src={logo.data} alt={`${job.companies?.name ?? "Company"} logo`} style={{ maxWidth: 120, maxHeight: 64, objectFit: "contain", alignSelf: "flex-start" }} />
          )}
          <h1 className="page-title">{job.title}</h1>
          <div className="job-facts" style={{ fontSize: "1rem" }}>
            <span className="row" style={gap(6)}>
              <Building2 size={16} aria-hidden /> {job.companies?.name}
            </span>
            <span className="row" style={gap(6)}>
              <MapPin size={16} aria-hidden /> {job.location}, {workMode[job.work_mode]}
            </span>
          </div>
        </header>
        <div className="prose" style={{ whiteSpace: "pre-line" }}>
          {job.description}
        </div>
        {job.job_skills.length > 0 && (
          <section className="stack" style={gap(14)}>
            <h2 style={{ fontSize: "1.25rem" }}>Skills for this role</h2>
            <SkillGroup title="Required" items={required} />
            <SkillGroup title="Good to have" items={preferred} />
          </section>
        )}
        {job.companies?.description && (
          <section className="stack" style={gap(10)}>
            <h2 style={{ fontSize: "1.25rem" }}>About {job.companies.name}</h2>
            <p className="muted measure">{job.companies.description}</p>
            {job.companies.website && (
              <a className="link row" style={gap(6)} href={job.companies.website} target="_blank" rel="noreferrer">
                Company website <ExternalLink size={14} aria-hidden />
              </a>
            )}
          </section>
        )}
      </article>
      <aside className="panel stack" style={{ ...gap(18), position: "sticky", top: 92 }}>
        <dl className="facts">
          <dt>Experience</dt>
          <dd>{job.experience}</dd>
          {pay && (
            <>
              <dt>Salary</dt>
              <dd>{pay}</dd>
            </>
          )}
          <dt>Posted</dt>
          <dd>{date(job.published_at)}</dd>
          {job.closes_at && (
            <>
              <dt>Closes</dt>
              <dd>{date(job.closes_at)}</dd>
            </>
          )}
        </dl>
        <ApplyBox jobId={job.id} title={job.title} open={open} />
      </aside>
    </div>
  )
}

function SkillGroup({
  title,
  items,
}: {
  title: string
  items: { min_level: number; skills: { name: string } | null }[]
}) {
  if (!items.length) return null
  return (
    <div className="stack" style={gap(8)}>
      <h3 className="small muted" style={{ fontWeight: 600 }}>
        {title}
      </h3>
      <ul className="list" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {items.map((s, i) => (
          <li key={i} className="list-item">
            <span style={{ fontWeight: 560 }}>{s.skills?.name}</span>
            <span className="muted small">{levelLabel[s.min_level]} level or above</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ApplyBox({ jobId, title, open }: { jobId: string; title: string; open: boolean }) {
  const { session, role } = useAuth()
  const [dialog, setDialog] = useState(false)
  const existing = useQuery({
    queryKey: ["my-application", jobId, session?.user.id],
    enabled: role === "student",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("job_applications")
        .select("id, stage, submitted_at")
        .eq("job_id", jobId)
        .maybeSingle()
      if (error) throw new Error(explain(error))
      return data
    },
  })

  if (!session)
    return (
      <div className="stack" style={gap(10)}>
        <Button asChild size="lg">
          <Link to={`/sign-in?next=/jobs/${jobId}`}>Sign in to apply</Link>
        </Button>
        <p className="muted small">
          New here?{" "}
          <Link className="link" to="/register">
            Create a student account
          </Link>
        </p>
      </div>
    )
  if (role !== "student")
    return <p className="muted small">Only student accounts can apply to jobs.</p>
  if (existing.isLoading) return <div className="skeleton" style={{ height: 52 }} />
  if (existing.data)
    return (
      <Notice tone="success" title={`You applied on ${date(existing.data.submitted_at)}`}>
        <p>
          Current stage: {stageLabel[existing.data.stage]}.{" "}
          <Link className="link" to="/student/applications">
            Track your applications
          </Link>
        </p>
      </Notice>
    )
  if (!open) return <p className="muted small">This job is no longer taking applications.</p>
  return (
    <>
      <Button size="lg" onClick={() => setDialog(true)}>
        Apply for this job
      </Button>
      <ApplyDialog open={dialog} onOpenChange={setDialog} jobId={jobId} title={title} />
    </>
  )
}

function ApplyDialog({
  open,
  onOpenChange,
  jobId,
  title,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  jobId: string
  title: string
}) {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [picked, setPicked] = useState<string[]>([])
  const [note, setNote] = useState("")
  const projects = useQuery({
    queryKey: ["submitted-projects", session?.user.id],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("id, title, submitted_at")
        .eq("status", "submitted")
        .order("submitted_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return data
    },
  })
  const account = useQuery({
    queryKey: ["account", session?.user.id],
    enabled: false,
  })
  const apply = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("job_applications").insert({
        job_id: jobId,
        student_id: session!.user.id,
        cover_note: note.trim() || null,
        shared: { project_ids: picked },
      })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-application", jobId] })
      queryClient.invalidateQueries({ queryKey: ["applications"] })
      onOpenChange(false)
    },
  })
  void account

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Apply for {title}</DialogTitle>
          <DialogDescription>
            The employer receives your name, email, profile details and claimed skills as they are
            right now, plus the projects you tick below. Later edits to your profile don't change
            what they received.
          </DialogDescription>
        </DialogHeader>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            apply.mutate()
          }}
        >
          <fieldset className="stack" style={{ ...gap(10), border: 0, padding: 0, margin: 0 }}>
            <legend className="field-label" style={{ marginBottom: 8 }}>
              Projects to share
            </legend>
            {projects.isLoading ? (
              <div className="skeleton" style={{ height: 40 }} />
            ) : !projects.data?.length ? (
              <p className="muted small">
                You have no submitted projects yet. You can still apply, or{" "}
                <Link className="link" to="/student/projects">
                  submit a project first
                </Link>
                .
              </p>
            ) : (
              projects.data.map((p) => (
                <label key={p.id} className="check">
                  <input
                    type="checkbox"
                    checked={picked.includes(p.id)}
                    onChange={(e) =>
                      setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))
                    }
                  />
                  <span>
                    {p.title} <span className="muted small">(submitted {date(p.submitted_at)})</span>
                  </span>
                </label>
              ))
            )}
          </fieldset>
          <TextArea
            label="Note to the employer"
            optional
            maxLength={2000}
            rows={4}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            hint="Why this role interests you, or anything they should know."
          />
          {apply.error && <Notice tone="error">{apply.error.message}</Notice>}
          <div className="row">
            <Submit pending={apply.isPending}>Send application</Submit>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
          <p className="muted small">
            <State tone="line">Claimed</State> skills are shown to the employer exactly as labelled.
          </p>
        </form>
      </DialogContent>
    </Dialog>
  )
}
