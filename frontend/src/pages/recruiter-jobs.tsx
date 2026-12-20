import { useState, type FormEvent } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { explain, supabase } from "@/lib/supabase"
import { date, salary, workMode } from "@/lib/format"
import {
  checkJob, jobActions, jobState, jobStateHint, jobStateLabel, today,
  type JobAction, type JobForm, type JobState,
} from "@/lib/jobs"
import { useRecruiter } from "@/pages/recruiter"
import { useSkillLibrary } from "@/lib/skills"
import { edb, levelText } from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextArea, TextField } from "@/ui"

const stateTone: Record<JobState, "teal" | "line" | "plain"> = {
  draft: "line", live: "teal", paused: "plain", expired: "plain", closed: "plain",
}

const filters: [JobState | "all", string][] = [
  ["all", "All"], ["draft", "Drafts"], ["live", "Live"], ["paused", "Paused"], ["closed", "Closed"],
]

type Job = {
  id: string
  title: string
  status: string
  paused_at: string | null
  published_at: string | null
  closes_at: string | null
  location: string
  work_mode: "on_site" | "hybrid" | "remote"
  updated_at: string
  job_applications: { count: number }[]
}

function useCompanyJobs(companyId: string | undefined) {
  return useQuery({
    queryKey: ["recruiter-jobs", companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("jobs")
        .select("id, title, status, paused_at, published_at, closes_at, location, work_mode, updated_at, job_applications(count)")
        .eq("company_id", companyId!)
        .order("updated_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return data as unknown as Job[]
    },
  })
}

/** Runs one lifecycle action. The database checks every rule again. */
function useJobAction() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: async ({ job, action, reason }: { job: { id: string }; action: JobAction; reason?: string }) => {
      if (action === "duplicate") {
        const { data, error } = await supabase.rpc("duplicate_job", { p_job: job.id })
        if (error) throw new Error(explain(error))
        return { action, copy: data }
      }
      const change =
        action === "publish" || action === "reopen" ? supabase.from("jobs").update({ status: "confirmed" }).eq("id", job.id)
        : action === "pause" ? supabase.from("jobs").update({ paused_at: new Date().toISOString() }).eq("id", job.id)
        : action === "resume" ? supabase.from("jobs").update({ paused_at: null }).eq("id", job.id)
        : action === "close" ? supabase.from("jobs").update({ status: "closed", closed_reason: reason?.trim() || null }).eq("id", job.id)
        : action === "delete" ? supabase.from("jobs").delete().eq("id", job.id)
        : null
      if (!change) return { action }
      const { error, count } = await change.select("id")
        .then((r) => ({ error: r.error, count: r.data?.length ?? 0 }))
      if (error) throw new Error(explain(error))
      if (count === 0) throw new Error("Nothing changed. The job may have been updated elsewhere; reload and try again.")
      return { action }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] })
      queryClient.invalidateQueries({ queryKey: ["recruiter-job"] })
      queryClient.invalidateQueries({ queryKey: ["recruiter-counts"] })
      if (result.action === "duplicate" && result.copy) navigate(`/recruiter/jobs/${result.copy}`)
      if (result.action === "delete") navigate("/recruiter/jobs")
    },
  })
}

const actionLabel: Record<JobAction, string> = {
  edit: "Edit", publish: "Publish", pause: "Pause", resume: "Resume", close: "Close",
  reopen: "Reopen", duplicate: "Duplicate", delete: "Delete",
}

function JobActions({ job, canPublish, hideEdit }: { job: Job | (Job & { job_applications: { count: number }[] }); canPublish: boolean; hideEdit?: boolean }) {
  const act = useJobAction()
  const [closing, setClosing] = useState(false)
  const applicants = job.job_applications?.[0]?.count ?? 0
  const actions = jobActions(job, { canPublish, applicants }).filter((a) => !(hideEdit && a === "edit"))

  function run(action: JobAction) {
    if (action === "close") return setClosing(true)
    if (action === "delete" && !window.confirm(`Delete the draft "${job.title}"? This can't be undone.`)) return
    act.mutate({ job, action })
  }

  return (
    <div className="stack" style={gap(8)}>
      <div className="row" style={{ ...gap(8), flexWrap: "wrap", justifyContent: "flex-end" }}>
        {actions.map((a) =>
          a === "edit" ? (
            <Button key={a} asChild size="sm" variant="outline">
              <Link to={`/recruiter/jobs/${job.id}`}>Edit</Link>
            </Button>
          ) : (
            <Button
              key={a}
              size="sm"
              variant={a === "publish" || a === "reopen" ? "default" : "outline"}
              disabled={act.isPending}
              onClick={() => run(a)}
            >
              {actionLabel[a]}
            </Button>
          ),
        )}
      </div>
      {act.error && <Notice tone="error">{act.error.message}</Notice>}
      <CloseDialog
        open={closing}
        title={job.title}
        pending={act.isPending}
        onClose={() => setClosing(false)}
        onConfirm={(reason) => act.mutate({ job, action: "close", reason }, { onSuccess: () => setClosing(false) })}
      />
    </div>
  )
}

function CloseDialog({ open, title, pending, onClose, onConfirm }: {
  open: boolean; title: string; pending: boolean; onClose: () => void; onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState("")
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close “{title}”?</DialogTitle>
          <DialogDescription>
            The job stops taking applications and leaves the job board. Applicants keep their record. You can reopen it later.
          </DialogDescription>
        </DialogHeader>
        <form className="form" onSubmit={(e) => { e.preventDefault(); onConfirm(reason) }}>
          <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} optional placeholder="For example: Position filled" />
          <div className="row" style={gap(8)}>
            <Submit pending={pending}>Close job</Submit>
            <Button type="button" variant="ghost" onClick={onClose}>Keep it open</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RecruiterJobs() {
  const me = useRecruiter()
  const jobs = useCompanyJobs(me.data?.company_id)
  const [filter, setFilter] = useState<JobState | "all">("all")
  if (me.isLoading) return <Loading />
  if (me.error || !me.data?.companies) return <LoadError error={me.error ?? "No company is linked to your account."} />
  const company = me.data.companies
  const canPublish = company.status === "verified"
  const on = today()
  const list = (jobs.data ?? []).filter((j) => {
    if (filter === "all") return true
    const state = jobState(j, on)
    return filter === "closed" ? state === "closed" || state === "expired" : state === filter
  })

  return (
    <>
      <PageHead
        title="Jobs"
        intro="Draft, publish and manage your company's vacancies."
        actions={<Button asChild><Link to="/recruiter/jobs/new">New job</Link></Button>}
      />
      <div className="stack" style={gap(16)}>
        {!canPublish && (
          <Notice title="You can draft jobs now">
            <p>Publishing opens once HI Skill has verified {company.name}. Ask for a check from your company profile.</p>
          </Notice>
        )}
        <div className="row" role="group" aria-label="Which jobs to show" style={{ ...gap(8), flexWrap: "wrap" }}>
          {filters.map(([value, label]) => (
            <Button key={value} size="sm" variant={filter === value ? "default" : "outline"} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label}
            </Button>
          ))}
        </div>
        <section className="panel">
          {jobs.isLoading ? (
            <Loading />
          ) : jobs.error ? (
            <LoadError error={jobs.error} retry={() => jobs.refetch()} />
          ) : !jobs.data!.length ? (
            <Empty title="No jobs yet" action={<Button asChild><Link to="/recruiter/jobs/new">Write your first job</Link></Button>}>
              Start with a draft. Only your company sees it until you publish.
            </Empty>
          ) : !list.length ? (
            <Empty title="No jobs here">Choose another filter to see the rest.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Status</th>
                  <th>Applicants</th>
                  <th>Updated</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((j) => {
                  const state = jobState(j, on)
                  return (
                    <tr key={j.id}>
                      <td>
                        <Link className="table-title" to={`/recruiter/jobs/${j.id}`}>{j.title}</Link>
                        <p className="muted small">{j.location}, {workMode[j.work_mode]}{j.closes_at ? `, closes ${date(j.closes_at)}` : ""}</p>
                      </td>
                      <td data-label="Status"><State tone={stateTone[state]}>{jobStateLabel[state]}</State></td>
                      <td data-label="Applicants">{j.job_applications?.[0]?.count ?? 0}</td>
                      <td data-label="Updated">{date(j.updated_at)}</td>
                      <td><JobActions job={j} canPublish={canPublish} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  )
}

function JobSkillEditor({ jobId }: { jobId: string | null }) {
  const qc = useQueryClient()
  const library = useSkillLibrary()
  const [skillId, setSkillId] = useState("")
  const [minLevel, setMinLevel] = useState("2")
  const [requirement, setRequirement] = useState("required")
  const [error, setError] = useState<string | null>(null)
  const rows = useQuery({
    queryKey: ["job-skills", jobId],
    enabled: !!jobId,
    queryFn: async () => {
      const { data, error: e } = await edb
        .from("job_skills")
        .select("skill_id,min_level,requirement,skills(name,category)")
        .eq("job_id", jobId!)
        .order("requirement")
      if (e) throw new Error(explain(e))
      return (data ?? []) as { skill_id: string; min_level: number; requirement: string; skills?: { name?: string; category?: string } | null }[]
    },
  })
  const add = useMutation({
    mutationFn: async () => {
      const { error: e } = await edb.from("job_skills").insert({
        job_id: jobId,
        skill_id: skillId,
        min_level: Number(minLevel),
        requirement,
      })
      if (e) throw new Error(explain(e))
    },
    onSuccess: () => {
      setSkillId("")
      setError(null)
      qc.invalidateQueries({ queryKey: ["job-skills", jobId] })
      qc.invalidateQueries({ queryKey: ["recruiter-job"] })
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await edb.from("job_skills").delete().eq("job_id", jobId!).eq("skill_id", id)
      if (e) throw new Error(explain(e))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["job-skills", jobId] })
      qc.invalidateQueries({ queryKey: ["recruiter-job"] })
    },
  })
  const existing = rows.data ?? []
  const taken = new Set(existing.map((r) => r.skill_id))
  const options: [string, string][] = [
    ["", "Choose a skill"],
    ...(library.data?.skills ?? []).filter((s) => !taken.has(s.id)).map((s) => [s.id, `${s.name} (${s.category})`] as [string, string]),
  ]
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Skill requirements</h2>
      <p className="muted small">
        Choose the skills and minimum level this job needs. Students see these on the job and in their skill gap
        analysis. Only verified evidence counts towards a requirement.
      </p>
      {!jobId ? (
        <p className="small muted">Save the job first. Then add the skills it requires.</p>
      ) : rows.isLoading ? (
        <Loading rows={1} />
      ) : rows.error ? (
        <LoadError error={rows.error} retry={() => rows.refetch()} />
      ) : (
        <>
          {existing.length === 0 ? (
            <p className="small muted">No skill requirements yet.</p>
          ) : (
            <div className="list">
              {existing.map((r) => (
                <div key={r.skill_id} className="list-item">
                  <div>
                    <strong>{r.skills?.name ?? "Skill"}</strong>
                    <p className="small muted">
                      {r.requirement === "required" ? "Required" : "Preferred"} · minimum{" "}
                      {levelText(r.min_level + 2)}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(r.skill_id)}>
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
          <SelectField label="Add a skill" value={skillId} onChange={(e) => setSkillId(e.target.value)} options={options} />
          <div className="grid-2">
            <SelectField
              label="Minimum verified level"
              value={minLevel}
              onChange={(e) => setMinLevel(e.target.value)}
              options={[
                ["1", "Entry: level 3 (Beginner)"],
                ["2", "Working: level 4 (Developing)"],
                ["3", "Strong: level 5 (Intermediate)"],
                ["4", "Advanced: level 6 (Advanced)"],
              ]}
            />
            <SelectField
              label="Priority"
              value={requirement}
              onChange={(e) => setRequirement(e.target.value)}
              options={[
                ["required", "Required"],
                ["preferred", "Preferred"],
              ]}
            />
          </div>
          {(error || add.error || remove.error) && (
            <Notice tone="error">{error ?? (add.error ?? remove.error)?.message}</Notice>
          )}
          <Button
            size="sm"
            disabled={!skillId || add.isPending}
            onClick={() => {
              if (!skillId) return setError("Choose a skill to add.")
              setError(null)
              add.mutate()
            }}
          >
            Add skill requirement
          </Button>
        </>
      )}
    </section>
  )
}

const emptyForm: JobForm = {
  title: "", description: "", location: "", work_mode: "on_site", experience: "Fresher",
  salary_min: "", salary_max: "", closes_at: "",
}

export function RecruiterJobEditor() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const me = useRecruiter()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const job = useQuery({
    queryKey: ["recruiter-job", id],
    enabled: !isNew,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("jobs")
        .select("*, job_applications(count)")
        .eq("id", id!)
        .maybeSingle()
      if (error) throw new Error(explain(error))
      return data as unknown as (Job & { description: string; experience: string; salary_min: number | null; salary_max: number | null; closed_reason: string | null }) | null
    },
  })
  const [errors, setErrors] = useState<Partial<Record<keyof JobForm, string>>>({})
  const save = useMutation({
    mutationFn: async ({ values, publish }: { values: NonNullable<ReturnType<typeof checkJob>["values"]>; publish: boolean }) => {
      if (isNew) {
        const { data, error } = await supabase
          .from("jobs")
          .insert({ ...values, company_id: me.data!.company_id, status: publish ? "confirmed" : "draft" })
          .select("id")
          .single()
        if (error) throw new Error(explain(error))
        return data.id
      }
      const { data, error } = await supabase
        .from("jobs")
        .update(publish ? { ...values, status: "confirmed" } : values)
        .eq("id", id!)
        .select("id")
      if (error) throw new Error(explain(error))
      if (!data.length) throw new Error("This job couldn't be saved. Reload and try again.")
      return id!
    },
    onSuccess: (savedId) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] })
      queryClient.invalidateQueries({ queryKey: ["recruiter-job"] })
      queryClient.invalidateQueries({ queryKey: ["recruiter-counts"] })
      navigate(isNew ? `/recruiter/jobs/${savedId}` : "/recruiter/jobs", { replace: isNew })
    },
  })

  if (me.isLoading || (!isNew && job.isLoading)) return <Loading />
  if (me.error || !me.data?.companies) return <LoadError error={me.error ?? "No company is linked to your account."} />
  if (job.error) return <LoadError error={job.error} retry={() => job.refetch()} />
  if (!isNew && !job.data)
    return (
      <Empty title="Job not found" action={<Button asChild variant="outline"><Link to="/recruiter/jobs">Back to jobs</Link></Button>}>
        It may have been deleted, or it belongs to another company.
      </Empty>
    )

  const canPublish = me.data.companies.status === "verified"
  const current = job.data
  const state = current ? jobState(current) : "draft"
  const initial: JobForm = current
    ? {
        title: current.title, description: current.description, location: current.location,
        work_mode: current.work_mode, experience: current.experience,
        salary_min: current.salary_min?.toString() ?? "", salary_max: current.salary_max?.toString() ?? "",
        closes_at: current.closes_at ?? "",
      }
    : emptyForm

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const form = new FormData(event.currentTarget)
    const read = (key: keyof JobForm) => String(form.get(key) ?? "")
    const checked = checkJob({
      title: read("title"), description: read("description"), location: read("location"),
      work_mode: read("work_mode"), experience: read("experience"),
      salary_min: read("salary_min"), salary_max: read("salary_max"), closes_at: read("closes_at"),
    })
    setErrors(checked.errors)
    if (checked.values) save.mutate({ values: checked.values, publish: submitter?.value === "publish" })
  }

  const draft = state === "draft"
  return (
    <>
      <PageHead
        title={isNew ? "New job" : current!.title}
        back={{ to: "/recruiter/jobs", label: "All jobs" }}
        intro={isNew ? "Saved as a draft until you publish." : jobStateHint[state]}
        actions={current && <State tone={stateTone[state]}>{jobStateLabel[state]}</State>}
      />
      <div className="grid-2">
        <form className="panel form" onSubmit={submit} noValidate key={current?.id ?? "new"}>
          {save.error && <Notice tone="error">{save.error.message}</Notice>}
          <TextField label="Job title" name="title" defaultValue={initial.title} maxLength={120} required error={errors.title} placeholder="For example: Junior data analyst" />
          <TextArea label="Description" name="description" defaultValue={initial.description} maxLength={6000} rows={10} required error={errors.description} hint="What the person will do, who they work with, and what they'll learn." />
          <div className="grid-2">
            <TextField label="Location" name="location" defaultValue={initial.location} maxLength={120} required error={errors.location} placeholder="For example: Hubballi, Karnataka" />
            <SelectField label="Work mode" name="work_mode" defaultValue={initial.work_mode} error={errors.work_mode} options={[["on_site", workMode.on_site], ["hybrid", workMode.hybrid], ["remote", workMode.remote]]} />
          </div>
          <TextField label="Experience" name="experience" defaultValue={initial.experience} maxLength={60} error={errors.experience} hint="For example: Fresher, or 0–2 years." />
          <div className="grid-2">
            <TextField label="Salary from (₹ a year)" name="salary_min" inputMode="numeric" defaultValue={initial.salary_min} optional error={errors.salary_min} />
            <TextField label="Salary to (₹ a year)" name="salary_max" inputMode="numeric" defaultValue={initial.salary_max} optional error={errors.salary_max} />
          </div>
          <TextField label="Closing date" name="closes_at" type="date" min={today()} defaultValue={initial.closes_at} optional error={errors.closes_at} hint="Leave empty to keep it open until you close it." />
          <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
            {draft ? (
              <>
                <Submit pending={save.isPending} value="draft" variant={canPublish ? "outline" : "default"}>Save draft</Submit>
                {canPublish && <Submit pending={save.isPending} value="publish">Save and publish</Submit>}
              </>
            ) : (
              <Submit pending={save.isPending} value="save">Save changes</Submit>
            )}
          </div>
          {draft && !canPublish && (
            <p className="small muted">Publishing opens once HI Skill has verified your company.</p>
          )}
        </form>
        <aside className="stack" style={gap(16)}>
          {current && (
            <section className="panel stack" style={gap(12)}>
              <h2>Manage this job</h2>
              <dl className="facts">
                <dt>Applicants</dt>
                <dd>{current.job_applications?.[0]?.count ?? 0}</dd>
                {current.published_at && (<><dt>Published</dt><dd>{date(current.published_at)}</dd></>)}
                {salary(current.salary_min, current.salary_max) && (<><dt>Salary</dt><dd>{salary(current.salary_min, current.salary_max)}</dd></>)}
                {current.closed_reason && (<><dt>Closed because</dt><dd>{current.closed_reason}</dd></>)}
              </dl>
              <JobActions job={current} canPublish={canPublish} hideEdit />
            </section>
          )}
          <JobSkillEditor jobId={current?.id ?? null} />
        </aside>
      </div>
    </>
  )
}
