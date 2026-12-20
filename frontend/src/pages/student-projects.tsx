import { useState, type FormEvent } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ExternalLink, FileText, GitBranch, Plus, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { bytes, date, dateTime } from "@/lib/format"
import { checkFile, mimeFor, openPrivateFile, projectFileRule, storageKey, upload } from "@/lib/files"
import { useEvidence, type Evidence } from "@/lib/skills"
import { AnalysisPanel, AnalysisResults } from "@/components/analysis"
import { edb, projectTypeLabels } from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextArea, TextField } from "@/ui"


export function StudentProjects() {
  const evidence = useEvidence()
  const data = evidence.data
  return (
    <>
      <PageHead
        title="Projects"
        intro="Your projects are the evidence behind your skills. Only submitted versions count, and they can't be changed afterwards."
        actions={
          <Button asChild>
            <Link to="/student/projects/new">
              <Plus aria-hidden /> New project
            </Link>
          </Button>
        }
      />
      {evidence.isLoading ? (
        <Loading rows={4} />
      ) : evidence.error ? (
        <LoadError error={evidence.error} retry={() => evidence.refetch()} />
      ) : data!.current.length === 0 ? (
        <section className="panel">
          <Empty
            title="No projects yet"
            action={
              <Button asChild>
                <Link to="/student/projects/new">
                  <Plus aria-hidden /> Add your first project
                </Link>
              </Button>
            }
          >
            Add a college project, an internship task or something you built yourself. Describe your own part, link the
            repository and upload files.
          </Empty>
        </section>
      ) : (
        <section className="panel">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Status</th>
                <th scope="col">Skills</th>
                <th scope="col">Files</th>
                <th scope="col">Last change</th>
              </tr>
            </thead>
            <tbody>
              {data!.current.map((p) => {
                const skills = data!.links.filter((l) => l.project_id === p.id).length
                const files = data!.files.filter((f) => f.project_id === p.id).length
                return (
                  <tr key={p.id}>
                    <td>
                      <Link className="table-title" to={`/student/projects/${p.id}`}>
                        {p.title}
                      </Link>
                      <span className="muted small">
                        Version {p.version}
                        {p.technologies.length > 0 && `, ${p.technologies.slice(0, 4).join(", ")}`}
                      </span>
                    </td>
                    <td data-label="Status">
                      <State tone={p.status === "submitted" ? "teal" : "line"}>{p.status === "submitted" ? "Submitted" : "Draft"}</State>
                    </td>
                    <td data-label="Skills">{skills}</td>
                    <td data-label="Files">{files}</td>
                    <td data-label="Last change">{date(p.submitted_at ?? p.updated_at)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}

type Draft = {
  title: string
  problem: string
  team_size: string
  personal_contribution: string
  repository_url: string
  live_url: string
  technologies: string
  project_type: string
  documentation_url: string
  video_url: string
}

const githubRepo = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}\/?$/

function validate(d: Draft) {
  const e: Partial<Record<keyof Draft, string>> = {}
  if (!d.title.trim()) e.title = "Give the project a title."
  const team = Number(d.team_size)
  if (d.team_size && (!Number.isInteger(team) || team < 1 || team > 50)) e.team_size = "Enter a number from 1 to 50."
  const repo = d.repository_url.trim()
  if (repo && !/^https:\/\//.test(repo)) e.repository_url = "Use a full address starting with https://"
  else if (repo.startsWith("https://github.com") && !githubRepo.test(repo))
    e.repository_url = "Link one repository, like https://github.com/yourname/project"
  if (d.live_url.trim() && !/^https:\/\/\S+\.\S+/.test(d.live_url.trim())) e.live_url = "Use a full address starting with https://"
  if (d.documentation_url.trim() && !/^https:\/\/\S+/.test(d.documentation_url.trim())) e.documentation_url = "Use a full address starting with https://"
  if (d.video_url.trim() && !/^https:\/\/\S+/.test(d.video_url.trim())) e.video_url = "Use a full address starting with https://"
  if (!projectTypeLabels[d.project_type]) e.project_type = "Choose a project type."
  if (d.technologies.split(",").filter((t) => t.trim()).length > 30) e.technologies = "List up to 30."
  return e
}

function toRow(d: Draft) {
  return {
    title: d.title.trim(),
    problem: d.problem.trim() || null,
    team_size: d.team_size ? Number(d.team_size) : null,
    personal_contribution: d.personal_contribution.trim() || null,
    repository_url: d.repository_url.trim().replace(/\/$/, "") || null,
    live_url: d.live_url.trim() || null,
    project_type: d.project_type,
    documentation_url: d.documentation_url.trim() || null,
    video_url: d.video_url.trim() || null,
    technologies: [...new Set(d.technologies.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 30),
  }
}

function ProjectFields({ d, set, errors }: { d: Draft; set: (k: keyof Draft, v: string) => void; errors: Partial<Record<keyof Draft, string>> }) {
  return (
    <div className="form-grid">
      <TextField className="span-2" label="Title" value={d.title} onChange={(e) => set("title", e.target.value)} error={errors.title} maxLength={120} />
      <TextArea
        className="span-2"
        label="What the project does"
        optional
        rows={4}
        maxLength={2000}
        value={d.problem}
        onChange={(e) => set("problem", e.target.value)}
        hint="The problem it solves and how it works, in plain words."
      />
      <TextField
        label="People in the team"
        optional
        inputMode="numeric"
        value={d.team_size}
        onChange={(e) => set("team_size", e.target.value)}
        error={errors.team_size}
        maxLength={2}
        hint="1 if you worked alone"
      />
      <TextField
        label="Technologies used"
        optional
        value={d.technologies}
        onChange={(e) => set("technologies", e.target.value)}
        error={errors.technologies}
        hint="Separate with commas: Python, Flask, PostgreSQL"
      />
      <TextArea
        className="span-2"
        label="Your own contribution"
        optional
        rows={4}
        maxLength={2000}
        value={d.personal_contribution}
        onChange={(e) => set("personal_contribution", e.target.value)}
        hint="Required to submit. Say exactly what you built or decided, especially in a team. Only your part is assessed."
      />
      <TextField
        label="Repository"
        optional
        inputMode="url"
        placeholder="https://github.com/yourname/project"
        value={d.repository_url}
        onChange={(e) => set("repository_url", e.target.value)}
        error={errors.repository_url}
        hint="A public repository. Private ones can't be read."
      />
      <TextField
        label="Live link"
        optional
        inputMode="url"
        placeholder="https://"
        value={d.live_url}
        onChange={(e) => set("live_url", e.target.value)}
        error={errors.live_url}
      />
      <SelectField
        label="Project type"
        value={d.project_type}
        onChange={(e) => set("project_type", e.target.value)}
        error={errors.project_type}
        options={Object.entries(projectTypeLabels)}
      />
      <TextField
        label="Documentation link"
        optional
        inputMode="url"
        placeholder="https://"
        value={d.documentation_url}
        onChange={(e) => set("documentation_url", e.target.value)}
        error={errors.documentation_url}
        hint="A README, report or design document. Uploading a file or link does not verify a skill by itself."
      />
      <TextField
        label="Demo video link"
        optional
        inputMode="url"
        placeholder="https://"
        value={d.video_url}
        onChange={(e) => set("video_url", e.target.value)}
        error={errors.video_url}
        hint="You can also upload a short MP4, WebM or MOV file as a project file."
      />
    </div>
  )
}

const emptyDraft: Draft = { title: "", problem: "", team_size: "", personal_contribution: "", repository_url: "", live_url: "", technologies: "", project_type: "software", documentation_url: "", video_url: "" }

export function NewProject() {
  const { session } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [d, setD] = useState<Draft>(emptyDraft)
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({})
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await edb
        .from("projects")
        .insert({ student_id: session!.user.id, ...toRow(d) })
        .select("id")
        .single()
      if (error) throw new Error(explain(error))
      return data.id
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["evidence"] })
      qc.invalidateQueries({ queryKey: ["student-summary"] })
      navigate(`/student/projects/${id}`, { replace: true })
    },
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    const next = validate(d)
    setErrors(next)
    if (Object.keys(next).length === 0) create.mutate()
  }
  return (
    <>
      <PageHead title="New project" intro="Saved as a draft. You can add skills and files next, then submit it." back={{ to: "/student/projects", label: "Projects" }} />
      <form className="panel form" onSubmit={submit} noValidate>
        <ProjectFields d={d} set={(k, v) => setD({ ...d, [k]: v })} errors={errors} />
        {create.error && <Notice tone="error">{create.error.message}</Notice>}
        <div className="row">
          <Submit pending={create.isPending}>Save draft</Submit>
          <Button asChild variant="ghost">
            <Link to="/student/projects">Cancel</Link>
          </Button>
        </div>
      </form>
    </>
  )
}

function useProject(id: string | undefined) {
  return useQuery({
    queryKey: ["project", id],
    enabled: !!id,
    queryFn: async () => {
      const [project, files, skills] = await Promise.all([
        supabase.from("projects").select("*").eq("id", id!).maybeSingle(),
        supabase.from("project_files").select("*").eq("project_id", id!).order("created_at"),
        supabase.from("project_skills").select("skill_id, skills(name)").eq("project_id", id!),
      ])
      for (const r of [project, files, skills]) if (r.error) throw new Error(explain(r.error))
      return { project: project.data, files: files.data ?? [], skills: skills.data ?? [] }
    },
  })
}

export function ProjectDetail() {
  const { projectId } = useParams()
  const location = useLocation()
  const failedCopies = (location.state as { failed?: string[] } | null)?.failed ?? []
  const q = useProject(projectId)
  const evidence = useEvidence()
  if (q.isLoading || evidence.isLoading) return <Loading rows={5} />
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />
  const p = q.data!.project
  if (!p)
    return (
      <>
        <PageHead title="Project not found" back={{ to: "/student/projects", label: "Projects" }} />
        <Empty title="This project doesn't exist or isn't yours" />
      </>
    )
  const newer = evidence.data?.projects.find((x) => x.previous_version_id === p.id)
  const versions: Evidence["projects"] = []
  if (evidence.data) {
    let cur = evidence.data.projects.find((x) => x.id === p.id)
    while (cur) {
      versions.push(cur)
      const prev: string | null = cur.previous_version_id
      cur = prev ? evidence.data.projects.find((x) => x.id === prev) : undefined
    }
  }
  const draft = p.status === "draft"

  return (
    <>
      <PageHead
        title={p.title}
        intro={`Version ${p.version}, ${draft ? "draft" : `submitted ${dateTime(p.submitted_at)}`}`}
        back={{ to: "/student/projects", label: "Projects" }}
        actions={<State tone={draft ? "line" : "teal"}>{draft ? "Draft" : "Submitted"}</State>}
      />
      {failedCopies.length > 0 && (
        <Notice tone="error" title="Some files weren't copied to this version">
          <p>{failedCopies.join(", ")}. Upload them again if you still need them.</p>
        </Notice>
      )}
      {newer && (
        <Notice title="A newer version exists">
          <p>
            This version is kept as it was submitted. <Link className="text-link" to={`/student/projects/${newer.id}`}>Open version {newer.version}</Link>
          </p>
        </Notice>
      )}
      <div className="grid-2" style={{ marginTop: newer ? 20 : 0 }}>
        <div className="stack" style={gap(20)}>
          {draft ? <DraftEditor p={p} /> : <SubmittedView p={p} />}
          <ProjectSkills projectId={p.id} draft={draft} linked={q.data!.skills.map((s) => s.skill_id)} names={q.data!.skills} />
          <ProjectFiles projectId={p.id} draft={draft} files={q.data!.files} />
        </div>
        <div className="stack" style={gap(20)}>
          <ProjectActions p={p} files={q.data!.files} skills={q.data!.skills.length} hasNewer={!!newer} />
          <AnalysisPanel projectId={p.id} status={p.analysis_status} draft={draft} />
          {versions.length > 1 && (
            <section className="panel">
              <div className="panel-head">
                <h2>Versions</h2>
              </div>
              <ol className="timeline">
                {versions.map((v) => (
                  <li key={v.id}>
                    {v.id === p.id ? (
                      <strong>Version {v.version} (this one)</strong>
                    ) : (
                      <Link className="text-link" to={`/student/projects/${v.id}`}>
                        Version {v.version}
                      </Link>
                    )}
                    <p className="muted small">{v.status === "submitted" ? `Submitted ${date(v.submitted_at)}` : "Draft"}</p>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
      {!draft && <AnalysisResults projectId={p.id} status={p.analysis_status} />}
    </>
  )
}

type Project = NonNullable<NonNullable<ReturnType<typeof useProject>["data"]>["project"]>

function refreshAll(qc: ReturnType<typeof useQueryClient>, id: string) {
  qc.invalidateQueries({ queryKey: ["project", id] })
  qc.invalidateQueries({ queryKey: ["evidence"] })
  qc.invalidateQueries({ queryKey: ["student-summary"] })
}

function DraftEditor({ p }: { p: Project }) {
  const qc = useQueryClient()
  const extra = p as unknown as { project_type?: string; documentation_url?: string | null; video_url?: string | null }
  const [d, setD] = useState<Draft>({
    title: p.title,
    problem: p.problem ?? "",
    team_size: p.team_size?.toString() ?? "",
    personal_contribution: p.personal_contribution ?? "",
    repository_url: p.repository_url ?? "",
    live_url: p.live_url ?? "",
    technologies: p.technologies.join(", "),
    project_type: extra.project_type ?? "software",
    documentation_url: extra.documentation_url ?? "",
    video_url: extra.video_url ?? "",
  })
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({})
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await edb.from("projects").update(toRow(d)).eq("id", p.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => refreshAll(qc, p.id),
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    const next = validate(d)
    setErrors(next)
    if (Object.keys(next).length === 0) save.mutate()
  }
  return (
    <form className="panel form" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>Details</h2>
      </div>
      <ProjectFields d={d} set={(k, v) => (save.reset(), setD({ ...d, [k]: v }))} errors={errors} />
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      {save.isSuccess && <Notice tone="success">Draft saved.</Notice>}
      <div className="row">
        <Submit pending={save.isPending}>Save draft</Submit>
      </div>
    </form>
  )
}

function SubmittedView({ p }: { p: Project }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Details</h2>
      </div>
      <dl className="facts">
        <dt>What it does</dt>
        <dd className="prewrap">{p.problem || "Not given"}</dd>
        <dt>Your contribution</dt>
        <dd className="prewrap">{p.personal_contribution}</dd>
        <dt>Team</dt>
        <dd>{p.team_size ? `${p.team_size} ${p.team_size === 1 ? "person" : "people"}` : "Not given"}</dd>
        <dt>Technologies</dt>
        <dd>{p.technologies.length ? p.technologies.join(", ") : "Not given"}</dd>
        <dt>Repository</dt>
        <dd>
          {p.repository_url ? (
            <a className="text-link" href={p.repository_url} target="_blank" rel="noreferrer noopener">
              <GitBranch size={14} aria-hidden /> {p.repository_url.replace("https://", "")}
            </a>
          ) : (
            "Not given"
          )}
        </dd>
        <dt>Live link</dt>
        <dd>
          {p.live_url ? (
            <a className="text-link" href={p.live_url} target="_blank" rel="noreferrer noopener">
              <ExternalLink size={14} aria-hidden /> {p.live_url.replace("https://", "")}
            </a>
          ) : (
            "Not given"
          )}
        </dd>
      </dl>
    </section>
  )
}

function ProjectSkills({
  projectId,
  draft,
  linked,
  names,
}: {
  projectId: string
  draft: boolean
  linked: string[]
  names: { skill_id: string; skills: { name: string } | null }[]
}) {
  const qc = useQueryClient()
  const evidence = useEvidence()
  const claimed = evidence.data?.skills ?? []
  const toggle = useMutation({
    mutationFn: async ({ skillId, on }: { skillId: string; on: boolean }) => {
      const { error } = on
        ? await supabase.from("project_skills").insert({ project_id: projectId, skill_id: skillId })
        : await supabase.from("project_skills").delete().eq("project_id", projectId).eq("skill_id", skillId)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => refreshAll(qc, projectId),
  })
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Skills it shows</h2>
        <p>{draft ? "Tick the skills from your profile that this project uses." : "Fixed when the project was submitted."}</p>
      </div>
      {!draft ? (
        names.length ? (
          <div className="chips">
            {names.map((n) => (
              <State key={n.skill_id} tone="line">
                {n.skills?.name}
              </State>
            ))}
          </div>
        ) : (
          <p className="muted">No skills were linked.</p>
        )
      ) : claimed.length === 0 ? (
        <Empty title="Add skills to your profile first" action={<Link className="text-link" to="/student/skills">Go to skills</Link>} />
      ) : (
        <div className="check-grid">
          {claimed.map((s) => (
            <label key={s.skill_id} className="check">
              <input
                type="checkbox"
                checked={linked.includes(s.skill_id)}
                disabled={toggle.isPending}
                onChange={(e) => toggle.mutate({ skillId: s.skill_id, on: e.target.checked })}
              />
              {s.name}
            </label>
          ))}
        </div>
      )}
      {toggle.error && <Notice tone="error">{toggle.error.message}</Notice>}
    </section>
  )
}

type FileRow = NonNullable<ReturnType<typeof useProject>["data"]>["files"][number]

function ProjectFiles({ projectId, draft, files }: { projectId: string; draft: boolean; files: FileRow[] }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const [problems, setProblems] = useState<string[]>([])
  const [progress, setProgress] = useState<string | null>(null)
  const used = files.reduce((a, f) => a + f.bytes, 0)

  const add = useMutation({
    mutationFn: async (list: File[]) => {
      const uid = session!.user.id
      const errors: string[] = []
      for (const [i, file] of list.entries()) {
        setProgress(`Uploading ${i + 1} of ${list.length}: ${file.name}`)
        const key = storageKey(uid, projectId, file.name)
        try {
          await upload(projectFileRule.bucket, key, file)
          const { error } = await supabase.from("project_files").insert({
            project_id: projectId,
            student_id: uid,
            file_name: file.name,
            storage_key: key,
            bytes: file.size,
            mime: mimeFor(file.name),
          })
          if (error) {
            await supabase.storage.from(projectFileRule.bucket).remove([key])
            throw new Error(`${file.name}: ${explain(error)}`)
          }
        } catch (e) {
          errors.push((e as Error).message)
        }
      }
      return errors
    },
    onSettled: (errors) => {
      setProgress(null)
      setProblems((p) => [...p, ...(errors ?? [])])
      refreshAll(qc, projectId)
    },
  })
  const remove = useMutation({
    mutationFn: async (f: FileRow) => {
      const s = await supabase.storage.from(projectFileRule.bucket).remove([f.storage_key])
      if (s.error) throw new Error(s.error.message)
      const { error } = await supabase.from("project_files").delete().eq("id", f.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => refreshAll(qc, projectId),
  })
  const mine = useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => {
      const { error } = await supabase.from("project_files").update({ is_contribution: on }).eq("id", id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => refreshAll(qc, projectId),
  })

  function pick(list: FileList | null) {
    if (!list) return
    const ok: File[] = []
    const bad: string[] = []
    for (const f of Array.from(list)) {
      const problem = checkFile(f, projectFileRule)
      if (problem) bad.push(problem)
      else ok.push(f)
    }
    if (files.length + ok.length > 30) {
      bad.push("A project can hold up to 30 files.")
      ok.splice(Math.max(0, 30 - files.length))
    }
    setProblems(bad)
    if (ok.length) add.mutate(ok)
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Files</h2>
        <p>
          Private to you. {files.length} file{files.length === 1 ? "" : "s"}, {bytes(used || 0)}.
          {draft && " Untick “My work” for files someone else made, such as a team member's report."}
        </p>
      </div>
      {files.length > 0 && (
        <div className="list">
          {files.map((f) => (
            <div key={f.id} className="list-item">
              <div className="row" style={gap(12)}>
                <FileText size={20} aria-hidden className="muted" />
                <div>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => openPrivateFile(projectFileRule.bucket, f.storage_key, f.file_name).catch((e: Error) => setProblems([e.message]))}
                  >
                    {f.file_name}
                  </button>
                  <p className="muted small">
                    {bytes(f.bytes)}
                    {!draft && (f.is_contribution ? ", your work" : ", not your own work")}
                  </p>
                </div>
              </div>
              {draft && (
                <div className="row" style={gap(8)}>
                  <label className="check small">
                    <input type="checkbox" checked={f.is_contribution} onChange={(e) => mine.mutate({ id: f.id, on: e.target.checked })} />
                    My work
                  </label>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${f.file_name}`} disabled={remove.isPending} onClick={() => remove.mutate(f)}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {draft && (
        <label
          className="dropzone"
          style={{ marginTop: files.length ? 16 : 0 }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            pick(e.dataTransfer.files)
          }}
        >
          <Upload aria-hidden />
          <strong>{progress ?? "Drop files here or choose them"}</strong>
          <span className="muted small">{projectFileRule.describe}</span>
          <input
            type="file"
            multiple
            className="sr-only"
            disabled={add.isPending}
            accept={projectFileRule.extensions.map((e) => "." + e).join(",")}
            onChange={(e) => {
              pick(e.target.files)
              e.target.value = ""
            }}
          />
        </label>
      )}
      {!draft && files.length === 0 && <p className="muted">No files were added.</p>}
      {(problems.length > 0 || remove.error || mine.error) && (
        <Notice tone="error">
          {[...problems, remove.error?.message, mine.error?.message].filter(Boolean).map((m) => (
            <p key={m}>{m}</p>
          ))}
        </Notice>
      )}
    </section>
  )
}

function ProjectActions({ p, files, skills, hasNewer }: { p: Project; files: FileRow[]; skills: number; hasNewer: boolean }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const draft = p.status === "draft"
  const missing = [
    !p.personal_contribution?.trim() && "describe your own contribution (and save the draft)",
    !p.repository_url && !p.live_url && files.length === 0 && "add a repository, a live link or at least one file",
    skills === 0 && "tick at least one skill it shows",
  ].filter(Boolean) as string[]

  const submit = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("projects").update({ status: "submitted" }).eq("id", p.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      setConfirming(false)
      refreshAll(qc, p.id)
    },
  })
  const revise = useMutation({
    mutationFn: async () => {
      const { data: id, error } = await supabase.rpc("revise_project", { p_project: p.id })
      if (error) throw new Error(explain(error))
      const uid = session!.user.id
      const failed: string[] = []
      for (const f of files) {
        const key = storageKey(uid, id, f.file_name)
        const c = await supabase.storage.from(projectFileRule.bucket).copy(f.storage_key, key)
        if (c.error) {
          failed.push(f.file_name)
          continue
        }
        const r = await supabase.from("project_files").insert({
          project_id: id,
          student_id: uid,
          file_name: f.file_name,
          storage_key: key,
          bytes: f.bytes,
          mime: f.mime,
          is_contribution: f.is_contribution,
        })
        if (r.error) failed.push(f.file_name)
      }
      return { id, failed }
    },
    onSuccess: ({ id, failed }) => {
      qc.invalidateQueries({ queryKey: ["evidence"] })
      navigate(`/student/projects/${id}`, { state: { failed } })
    },
  })
  const remove = useMutation({
    mutationFn: async () => {
      if (files.length) {
        const s = await supabase.storage.from(projectFileRule.bucket).remove(files.map((f) => f.storage_key))
        if (s.error) throw new Error(s.error.message)
      }
      const { error } = await supabase.from("projects").delete().eq("id", p.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["evidence"] })
      qc.invalidateQueries({ queryKey: ["student-summary"] })
      navigate("/student/projects", { replace: true })
    },
  })

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{draft ? "Submit" : "Change this project"}</h2>
      </div>
      {draft ? (
        <div className="stack" style={gap(12)}>
          {missing.length > 0 ? (
            <div className="small">
              <p>Before you submit:</p>
              <ul className="todo">
                {missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="small">Ready to submit. The submitted version is frozen, so anything you share later stays exactly as it was.</p>
          )}
          <Button disabled={missing.length > 0} onClick={() => setConfirming(true)}>
            Submit project
          </Button>
          <Button
            variant="ghost"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Delete the draft "${p.title}" and its ${files.length} file(s)? This can't be undone.`)) remove.mutate()
            }}
          >
            Delete draft
          </Button>
        </div>
      ) : hasNewer ? (
        <p className="small muted">You've already started a newer version.</p>
      ) : (
        <div className="stack" style={gap(12)}>
          <p className="small">Start a new version to make changes. This version stays as submitted, along with anything already shared.</p>
          <Button variant="outline" disabled={revise.isPending} onClick={() => revise.mutate()}>
            {revise.isPending ? "Copying files…" : "Start a new version"}
          </Button>
        </div>
      )}
      {(submit.error || revise.error || remove.error) && (
        <Notice tone="error">{submit.error?.message ?? revise.error?.message ?? remove.error?.message}</Notice>
      )}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit “{p.title}”?</DialogTitle>
            <DialogDescription>
              After submitting you can't edit this version, its skills or its files. You can start a new version at any time.
            </DialogDescription>
          </DialogHeader>
          <div className="row">
            <Button disabled={submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending ? "Submitting…" : "Submit project"}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep editing
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
