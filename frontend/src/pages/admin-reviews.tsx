import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { dateTime } from "@/lib/format"
import { explain } from "@/lib/supabase"
import {
  callRpc,
  edb,
  evidenceTypeText,
  levelText,
  projectTypeLabels,
  statusText,
} from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextArea } from "@/ui"

type SubmittedProject = {
  id: string
  title: string
  problem: string | null
  personal_contribution: string | null
  project_type?: string
  repository_url: string | null
  live_url: string | null
  documentation_url?: string | null
  video_url?: string | null
  technologies: string[]
  submitted_at: string | null
  project_skills?: { skills?: { id?: string; name?: string } | null }[]
  project_files?: { name?: string; is_contribution?: boolean }[]
}

type Appeal = {
  id: string
  decision_id: string
  student_id: string
  reason: string
  status: string
  resolution: string | null
  created_at: string
  resolved_at: string | null
  decision?: {
    skill_id?: string
    status?: string
    level?: number | null
    explanation?: string
    title?: string | null
    evidence_type?: string | null
    created_at?: string
  } | null
  skill_name?: string
  student_name?: string
}

export function AdminReviews() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<"projects" | "appeals">("projects")

  const projects = useQuery({
    queryKey: ["admin-project-reviews"],
    queryFn: async () => {
      const { data, error } = await edb
        .from("projects")
        .select(
          "id,title,problem,personal_contribution,project_type,repository_url,live_url," +
            "documentation_url,video_url,technologies,submitted_at," +
            "project_skills(skills(id,name))",
        )
        .eq("status", "submitted")
        .order("submitted_at", { ascending: true })
      if (error) throw new Error(explain(error))
      return (data ?? []) as SubmittedProject[]
    },
  })
  const appeals = useQuery({
    queryKey: ["admin-appeals"],
    queryFn: async () => {
      const { data, error } = await edb
        .from("verification_appeals")
        .select("id,decision_id,student_id,reason,status,resolution,created_at,resolved_at")
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      const rows = (data ?? []) as Appeal[]
      if (rows.length === 0) return rows
      const decisionIds = [...new Set(rows.map((r) => r.decision_id))]
      const studentIds = [...new Set(rows.map((r) => r.student_id))]
      const [decisions, users, skills] = await Promise.all([
        edb.from("verification_decisions").select("id,skill_id,status,level,explanation,title,evidence_type,created_at").in("id", decisionIds),
        edb.from("users").select("id,display_name").in("id", studentIds),
        edb.from("skills").select("id,name"),
      ])
      for (const r of [decisions, users, skills]) if (r.error) throw new Error(explain(r.error))
      const decisionMap = new Map<string, Record<string, unknown>>(
        (decisions.data ?? []).map((d: Record<string, unknown>) => [String(d.id), d] as [string, Record<string, unknown>]),
      )
      const userMap = new Map<string, string>(
        (users.data ?? []).map((u: Record<string, unknown>) => [String(u.id), String(u.display_name ?? "Student")] as [string, string]),
      )
      const skillMap = new Map<string, string>(
        (skills.data ?? []).map((s: Record<string, unknown>) => [String(s.id), String(s.name ?? "Skill")] as [string, string]),
      )
      return rows.map((r) => {
        const d = decisionMap.get(r.decision_id) as Record<string, unknown> | undefined
        return {
          ...r,
          decision: d,
          skill_name: d ? skillMap.get(String(d.skill_id)) : undefined,
          student_name: userMap.get(r.student_id),
        }
      })
    },
  })
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-project-reviews"] })
    qc.invalidateQueries({ queryKey: ["admin-appeals"] })
    qc.invalidateQueries({ queryKey: ["evidence-portfolio"] })
  }

  return (
    <>
      <PageHead
        title="Reviews and appeals"
        intro="Review submitted projects against skill rubrics without seeing student identity, and resolve verification appeals."
      />
      <div className="stack" style={gap(18)}>
        <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
          <Button variant={tab === "projects" ? "default" : "outline"} size="sm" onClick={() => setTab("projects")}>
            Projects to review ({projects.data?.length ?? 0})
          </Button>
          <Button variant={tab === "appeals" ? "default" : "outline"} size="sm" onClick={() => setTab("appeals")}>
            Appeals ({appeals.data?.length ?? 0})
          </Button>
        </div>

        {tab === "projects" && (
          <>
            <Notice title="Blind project review">
              Student names, colleges, photographs and personal details are not loaded in this queue. Review only the
              project work and its stated individual contribution. Do not search for identity information.
            </Notice>
            {projects.isLoading ? (
              <Loading rows={3} />
            ) : projects.error ? (
              <LoadError error={projects.error} retry={() => projects.refetch()} />
            ) : (projects.data ?? []).length === 0 ? (
              <section className="panel"><Empty title="No submitted projects waiting">Submitted projects appear here for review.</Empty></section>
            ) : (
              projects.data!.map((p) => <ProjectReviewCard key={p.id} project={p} onDone={invalidate} />)
            )}
          </>
        )}

        {tab === "appeals" && (
          <>
            {appeals.isLoading ? (
              <Loading rows={3} />
            ) : appeals.error ? (
              <LoadError error={appeals.error} retry={() => appeals.refetch()} />
            ) : (appeals.data ?? []).length === 0 ? (
              <section className="panel"><Empty title="No appeals yet">Students can appeal a verification decision from their Verified skills page.</Empty></section>
            ) : (
              (appeals.data ?? []).map((a) => <AppealCard key={a.id} appeal={a} onDone={invalidate} />)
            )}
          </>
        )}
      </div>
    </>
  )
}

function ProjectReviewCard({ project: p, onDone }: { project: SubmittedProject; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [decision, setDecision] = useState("verified")
  const [level, setLevel] = useState("4")
  const [feedback, setFeedback] = useState("")
  const [met, setMet] = useState("")
  const [missed, setMissed] = useState("")
  const [blinded, setBlinded] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: () =>
      callRpc<string>("admin_review_project", {
        p_project: p.id,
        p_decision: decision,
        p_feedback: feedback.trim(),
        p_criteria_met: met.split("\n").map((s) => s.trim()).filter(Boolean),
        p_criteria_missed: missed.split("\n").map((s) => s.trim()).filter(Boolean),
        p_demonstrated_level: decision === "verified" ? Number(level) : null,
        p_blinded: blinded,
      }),
    onSuccess: onDone,
  })
  const skillNames = (p.project_skills ?? []).map((ps) => ps.skills?.name).filter(Boolean)
  function send(e: FormEvent) {
    e.preventDefault()
    if (feedback.trim().length < 10) return setError("Write feedback of at least 10 characters.")
    if (decision === "verified" && (!Number.isInteger(Number(level)) || Number(level) < 3 || Number(level) > 7))
      return setError("Choose a demonstrated level from 3 to 7.")
    setError(null)
    mutation.mutate()
  }
  return (
    <article className="panel stack" style={gap(10)}>
      <div className="spread">
        <div>
          <h3>{p.title}</h3>
          <p className="small muted">
            {projectTypeLabels[p.project_type ?? "other"] ?? p.project_type} · submitted {dateTime(p.submitted_at)} ·
            project {p.id.slice(0, 8)}
          </p>
          <p className="small">Skills linked: {skillNames.join(", ") || "none"}</p>
          <p className="small muted">
            Technical fields: individual contribution self-declared, no identity fields. Technical fields are not run or
            executed by HI Skill.
          </p>
        </div>
        <State tone="line">Awaiting review</State>
      </div>
      {p.problem && <p>{p.problem}</p>}
      {p.personal_contribution && <p className="small"><strong>Individual contribution:</strong> {p.personal_contribution}</p>}
      <p className="small muted">
        Technologies: {p.technologies.join(", ") || "—"}
        {(p.project_files ?? []).length > 0 && ` · Files: ${(p.project_files ?? []).map((f) => f.name).join(", ")}`}
      </p>
      <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
        {p.repository_url && <a className="text-link small" href={p.repository_url} target="_blank" rel="noreferrer">Repository</a>}
        {p.live_url && <a className="text-link small" href={p.live_url} target="_blank" rel="noreferrer">Live link</a>}
        {p.documentation_url && <a className="text-link small" href={p.documentation_url} target="_blank" rel="noreferrer">Documentation</a>}
        {p.video_url && <a className="text-link small" href={p.video_url} target="_blank" rel="noreferrer">Demo video</a>}
      </div>
      <p className="small muted">Verify that the work matches the linked skills. If the contribution is unclear, choose further evidence required or partially demonstrated.</p>
      <div className="row">
        <Button size="sm" variant="outline" onClick={() => setOpen(!open)}>
          {open ? "Close review form" : "Review project"}
        </Button>
      </div>
      {open && (
        <form className="form" onSubmit={send} noValidate>
          <div className="form-grid">
            <SelectField
              label="Decision"
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              options={[
                ["verified", "Verified for linked skills"],
                ["partially_demonstrated", "Partially demonstrated"],
                ["further_evidence_required", "Further evidence required"],
                ["rejected", "Rejected"],
              ]}
            />
            {decision === "verified" && (
              <SelectField
                label="Demonstrated level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                options={[
                  ["3", "3 · Beginner"],
                  ["4", "4 · Developing"],
                  ["5", "5 · Intermediate"],
                  ["6", "6 · Advanced"],
                  ["7", "7 · Expert (requires human override audit)"],
                ]}
              />
            )}
            <TextArea
              className="span-2"
              label="Feedback"
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              maxLength={4000}
              hint="Explain the decision using the rubric and the evidence you saw."
            />
            <TextArea label="Criteria met (one per line)" optional rows={2} value={met} onChange={(e) => setMet(e.target.value)} />
            <TextArea label="Criteria missed (one per line)" optional rows={2} value={missed} onChange={(e) => setMissed(e.target.value)} />
          </div>
          <label className="row" style={{ ...gap(8), alignItems: "center" }}>
            <input type="checkbox" checked={blinded} onChange={(e) => setBlinded(e.target.checked)} />
            <span className="small">Blind review kept on (identity fields were not shown or used)</span>
          </label>
          {(error || mutation.error) && <Notice tone="error">{error ?? mutation.error?.message}</Notice>}
          <Submit pending={mutation.isPending}>Save project review</Submit>
        </form>
      )}
    </article>
  )
}

function AppealCard({ appeal: a, onDone }: { appeal: Appeal; onDone: () => void }) {
  const [status, setStatus] = useState("accepted")
  const [resolution, setResolution] = useState("")
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: () =>
      callRpc<void>("resolve_verification_appeal", {
        p_appeal: a.id,
        p_status: status,
        p_resolution: resolution.trim(),
      }),
    onSuccess: onDone,
  })
  function send(e: FormEvent) {
    e.preventDefault()
    if (resolution.trim().length < 5) return setError("Write a resolution note of at least 5 characters.")
    setError(null)
    mutation.mutate()
  }
  return (
    <article className="panel stack" style={gap(10)}>
      <div className="spread">
        <div>
          <h3>{a.student_name ?? "Student"} · {a.skill_name ?? "Skill"}</h3>
          <p className="small muted">
            Appeal {a.id.slice(0, 8)} · submitted {dateTime(a.created_at)}
            {a.resolved_at ? ` · resolved ${dateTime(a.resolved_at)}` : ""}
          </p>
        </div>
        <State tone={a.status === "open" ? "line" : a.status === "accepted" ? "teal" : "plain"}>{a.status}</State>
      </div>
      {a.decision && (
        <div className="small">
          <strong>Decision being appealed:</strong> {statusText(a.decision.status)} · {levelText(a.decision.level)} ·{" "}
          {evidenceTypeText(a.decision.evidence_type)}
          <p>{a.decision.explanation}</p>
        </div>
      )}
      <div>
        <strong>Student's reason</strong>
        <p>{a.reason}</p>
      </div>
      {a.resolution && <p className="small"><strong>Resolution:</strong> {a.resolution}</p>}
      {a.status === "open" && (
        <form className="form" onSubmit={send} noValidate>
          <SelectField
            label="Outcome"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              ["accepted", "Accepted: re-review the evidence"],
              ["rejected", "Rejected: decision stands"],
            ]}
          />
          <TextArea
            label="Resolution note"
            rows={3}
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            maxLength={2000}
            hint="Accepted appeals create a fairness audit event. Recompute the student's skill after adding or re-evaluating evidence."
          />
          {(error || mutation.error) && <Notice tone="error">{error ?? mutation.error?.message}</Notice>}
          <Submit pending={mutation.isPending}>Resolve appeal</Submit>
        </form>
      )}
    </article>
  )
}
