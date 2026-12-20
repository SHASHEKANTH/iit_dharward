import { useState, type FormEvent } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { date, dateTime } from "@/lib/format"
import { explain } from "@/lib/supabase"
import {
  callRpc,
  claimedLevelText,
  downloadPdf,
  edb,
  evidenceTypeText,
  levelText,
  outcomeText,
  projectTypeLabels,
  statusText,
  statusTone,
  taskTypeLabels,
  type ClaimedItem,
  type PracticalSubmission,
  type ProjectReviewLite,
  type ReadinessRequirement,
  type VerificationItem,
} from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextArea, TextField } from "@/ui"

export type CandidateRow = {
  application_id: string
  job_id: string
  job_title: string
  stage: string
  applied_at: string
  student_id: string
  display_name: string
  claimed_count: number
  verified_count: number
  practical_passed: number
  projects_reviewed: number
}

export type CandidateEvidence = {
  student: { id: string; display_name: string }
  profile: Record<string, string | number | boolean | null> | null
  claimed: ClaimedItem[]
  verified: VerificationItem[]
  projects: {
    id: string
    title: string
    project_type?: string
    problem?: string | null
    personal_contribution?: string | null
    repository_url?: string | null
    live_url?: string | null
    documentation_url?: string | null
    video_url?: string | null
    technologies?: string[]
    submitted_at?: string | null
    skills?: { id: string; name: string }[]
    files?: { name: string; bytes: number; is_contribution: boolean }[]
    analysis?: { summary: string; limitations: string[]; created_at?: string } | null
    latest_review?: ProjectReviewLite | null
  }[]
  practical: (PracticalSubmission & { requirements?: string })[]
  assessments: {
    attempt_id: string
    title: string
    submitted_at: string
    mode: string
    score: number | null
    max_score: number | null
    result?: {
      total?: { percent?: number }
      skills?: { label?: string; level?: number | null; percent?: number | null; count?: number }[]
    }
  }[]
  reviews: {
    id: string
    job_id: string | null
    decision: string
    feedback: string | null
    strengths: string[]
    concerns: string[]
    created_at: string
  }[]
  requests: {
    id: string
    job_id: string | null
    skill_id: string | null
    kind: string
    message: string
    ref_id: string | null
    status: string
    response_note: string | null
    created_at: string
    responded_at: string | null
  }[]
  applications: {
    application_id: string
    job_id: string
    job_title: string
    stage: string
    submitted_at: string
    cover_note: string | null
  }[]
  job?: { id: string; title: string; requirements: ReadinessRequirement[] } | null
}

type TaskOption = { id: string; title: string; skill_id: string; task_type: string; target_level: number }

export function RecruiterCandidates() {
  const navigate = useNavigate()
  const rows = useQuery({
    queryKey: ["recruiter-candidates"],
    queryFn: () => callRpc<CandidateRow[]>("recruiter_candidates"),
  })
  const [jobId, setJobId] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  if (rows.isLoading) return <Loading rows={4} />
  if (rows.error) return <LoadError error={rows.error} retry={() => rows.refetch()} />
  const data = rows.data ?? []
  const jobs = [...new Map(data.map((r) => [r.job_id, r.job_title])).entries()]
  const toggle = (row: CandidateRow) => {
    if (jobId && jobId !== row.job_id) {
      setJobId(row.job_id)
      setPicked([row.student_id])
      return
    }
    setJobId(row.job_id)
    setPicked((p) => (p.includes(row.student_id) ? p.filter((id) => id !== row.student_id) : [...p, row.student_id]))
  }
  return (
    <>
      <PageHead
        title="Applicants and evidence"
        intro="Every candidate here applied to one of your company's jobs. Evidence is shown only for the application you open."
      />
      <div className="stack" style={gap(16)}>
        {data.length === 0 ? (
          <section className="panel">
            <Empty title="No applications yet" action={<Button asChild><Link to="/recruiter/jobs/new">Publish a job</Link></Button>}>
              When a student applies, their claimed and verified skills appear here.
            </Empty>
          </section>
        ) : (
          <>
            <section className="panel stack" style={gap(10)}>
              <div className="spread" style={{ flexWrap: "wrap" }}>
                <h2>Compare candidates</h2>
                <Button
                  disabled={!jobId || picked.length < 2}
                  onClick={() => navigate(`/recruiter/compare?job=${jobId}&students=${picked.join(",")}`)}
                >
                  Compare selected ({picked.length})
                </Button>
              </div>
              <p className="small muted">
                Pick candidates for the same job. Comparison uses only job-relevant verified skills, practical results,
                project reviews and assessment completeness. No personal attributes are used.
              </p>
            </section>
            <section className="panel">
              <table className="table">
                <thead>
                  <tr>
                    <th>Compare</th>
                    <th>Candidate</th>
                    <th>Job applied</th>
                    <th>Stage</th>
                    <th>Claimed</th>
                    <th>Verified</th>
                    <th>Practical passed</th>
                    <th>Projects reviewed</th>
                    <th>Applied</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.map((r) => (
                    <tr key={r.application_id}>
                      <td data-label="Compare">
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.display_name} for comparison`}
                          checked={jobId === r.job_id && picked.includes(r.student_id)}
                          onChange={() => toggle(r)}
                        />
                      </td>
                      <td data-label="Candidate"><strong>{r.display_name}</strong></td>
                      <td data-label="Job applied">{r.job_title}</td>
                      <td data-label="Stage"><State tone={r.stage === "shortlisted" || r.stage === "interview" ? "teal" : "line"}>{r.stage.replaceAll("_", " ")}</State></td>
                      <td data-label="Claimed">{r.claimed_count}</td>
                      <td data-label="Verified">{r.verified_count}</td>
                      <td data-label="Practical passed">{r.practical_passed}</td>
                      <td data-label="Projects reviewed">{r.projects_reviewed}</td>
                      <td data-label="Applied">{date(r.applied_at)}</td>
                      <td>
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/recruiter/candidates/${r.student_id}?job=${r.job_id}&application=${r.application_id}`}>
                            View evidence
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <p className="small muted">Jobs in this list: {jobs.map(([, title]) => title).join(", ")}.</p>
          </>
        )}
      </div>
    </>
  )
}

function useCandidate(studentId: string, jobId: string, applicationId: string) {
  return useQuery({
    queryKey: ["recruiter-candidate", studentId, jobId, applicationId],
    enabled: !!studentId,
    queryFn: () =>
      callRpc<CandidateEvidence>("recruiter_candidate_evidence", {
        p_student: studentId,
        p_job: jobId || null,
        p_application: applicationId || null,
      }),
  })
}

function usePublishedTasks() {
  return useQuery({
    queryKey: ["published-practical-tasks"],
    queryFn: async () => {
      const { data, error } = await edb
        .from("practical_tasks")
        .select("id,title,skill_id,task_type,target_level")
        .eq("status", "published")
        .order("title")
      if (error) throw new Error(explain(error))
      return (data ?? []) as TaskOption[]
    },
  })
}

export function RecruiterCandidate() {
  const { studentId = "" } = useParams()
  const [params] = useSearchParams()
  const jobId = params.get("job") ?? ""
  const applicationId = params.get("application") ?? ""
  const qc = useQueryClient()
  const candidate = useCandidate(studentId, jobId, applicationId)
  const tasks = usePublishedTasks()
  const [decision, setDecision] = useState("none")
  const [feedback, setFeedback] = useState("")
  const [strengths, setStrengths] = useState("")
  const [concerns, setConcerns] = useState("")
  const [kind, setKind] = useState("evidence")
  const [skillId, setSkillId] = useState("")
  const [taskRef, setTaskRef] = useState("")
  const [message, setMessage] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["recruiter-candidate", studentId] })
    qc.invalidateQueries({ queryKey: ["recruiter-candidates"] })
  }
  const review = useMutation({
    mutationFn: () =>
      callRpc<string>("record_candidate_review", {
        p_student: studentId,
        p_job: jobId,
        p_decision: decision,
        p_feedback: feedback.trim() || null,
        p_strengths: strengths.split(",").map((s) => s.trim()).filter(Boolean),
        p_concerns: concerns.split(",").map((s) => s.trim()).filter(Boolean),
      }),
    onSuccess: () => {
      setFeedback("")
      setStrengths("")
      setConcerns("")
      invalidate()
    },
  })
  const request = useMutation({
    mutationFn: () =>
      callRpc<string>("request_candidate_evidence", {
        p_student: studentId,
        p_job: jobId,
        p_skill: skillId || null,
        p_kind: kind,
        p_message: message.trim(),
        p_ref: kind === "practical_task" ? taskRef : null,
      }),
    onSuccess: () => {
      setMessage("")
      setTaskRef("")
      invalidate()
    },
  })
  const pdf = useMutation({
    mutationFn: () =>
      downloadPdf(
        `/reports/candidate/${studentId}?pdf=true${jobId ? `&job_id=${jobId}` : ""}${applicationId ? `&application_id=${applicationId}` : ""}`,
        "HI-Skill-candidate-evidence-report.pdf",
        "Could not build the candidate report.",
      ),
  })
  if (candidate.isLoading) return <Loading rows={5} />
  if (candidate.error) return <LoadError error={candidate.error} retry={() => candidate.refetch()} />
  const c = candidate.data!
  const p = c.profile ?? {}
  const verified = c.verified.filter((v) => v.status === "verified")
  const otherDecisions = c.verified.filter((v) => v.status !== "verified")
  const job = c.job
  const missing = (job?.requirements ?? []).filter((r) => r.status !== "met")
  const skills = [...c.verified.map((v) => ({ id: v.skill_id, name: v.name })), ...c.claimed.map((k) => ({ id: k.skill_id, name: k.name }))]
  const uniqueSkills = [...new Map(skills.map((s) => [s.id, s])).values()]

  function submitReview(e: FormEvent) {
    e.preventDefault()
    if (!jobId) return setFormError("Open the candidate from an application before recording a review.")
    if (decision === "none" && feedback.trim().length < 5) return setFormError("Write feedback or choose a decision.")
    setFormError(null)
    review.mutate()
  }
  function submitRequest(e: FormEvent) {
    e.preventDefault()
    if (!jobId) return setFormError("Open the candidate from an application before sending a request.")
    if (message.trim().length < 5) return setFormError("Write a message for the candidate.")
    if (kind === "practical_task" && !taskRef) return setFormError("Choose a published practical task to assign.")
    setFormError(null)
    request.mutate()
  }

  return (
    <>
      <PageHead
        title={c.student.display_name}
        intro={job ? `Evidence for ${job.title}. Only evidence for your company's application is shown.` : "Candidate evidence for your company's application."}
        back={{ to: "/recruiter/candidates", label: "Applicants" }}
        actions={
          <Button disabled={pdf.isPending} onClick={() => pdf.mutate()}>
            Download candidate PDF report
          </Button>
        }
      />
      <div className="stack" style={gap(20)}>
        {pdf.error && <Notice tone="error">{pdf.error.message}</Notice>}
        <section className="panel stack" style={gap(10)}>
          <h2>Candidate overview</h2>
          <dl className="facts">
            <dt>Education</dt>
            <dd>{String(p.education ?? "Not added")}{p.course ? ` · ${p.course}` : ""}{p.specialisation ? ` · ${p.specialisation}` : ""}</dd>
            <dt>Graduation year</dt>
            <dd>{String(p.graduation_year ?? "—")}</dd>
            <dt>Experience</dt>
            <dd>{String(p.experience ?? "Not added")}</dd>
            <dt>Location</dt>
            <dd>{String(p.location ?? "—")}</dd>
            <dt>Target role</dt>
            <dd>{String(p.target_role ?? "—")}</dd>
            <dt>Applications</dt>
            <dd>
              {c.applications.map((a) => (
                <span key={a.application_id} className="chips" style={{ marginRight: 8 }}>
                  <State tone="line">{a.job_title} · {a.stage.replaceAll("_", " ")}</State>
                </span>
              ))}
            </dd>
          </dl>
          {c.applications.find((a) => a.application_id === applicationId)?.cover_note && (
            <p className="small"><strong>Cover note:</strong> {c.applications.find((a) => a.application_id === applicationId)?.cover_note}</p>
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Evidence-based skill profile</h2>
          {job ? (
            <>
              <p className="small muted">
                Required levels use the HI Skill scale (3 Beginner to 7 Expert). Only verified evidence counts.
                {missing.length > 0 ? ` Missing or insufficient evidence: ${missing.map((m) => m.name).join(", ")}.` : " All required evidence is met."}
              </p>
              <table className="table">
                <thead>
                  <tr>
                    <th>Skill</th>
                    <th>Priority</th>
                    <th>Job-required level</th>
                    <th>Candidate-demonstrated</th>
                    <th>Status</th>
                    <th>Supporting evidence / next step</th>
                  </tr>
                </thead>
                <tbody>
                  {job.requirements.map((r) => (
                    <tr key={r.name}>
                      <td data-label="Skill"><strong>{r.name}</strong></td>
                      <td data-label="Priority">{r.requirement}</td>
                      <td data-label="Required level">{levelText(r.required_level)}</td>
                      <td data-label="Demonstrated">{r.actual_level == null ? "Insufficient evidence" : levelText(r.actual_level)}</td>
                      <td data-label="Status">
                        <State tone={r.status === "met" ? "teal" : r.status === "below_required" ? "line" : "plain"}>
                          {r.status === "met" ? "Met" : r.status === "below_required" ? "Below required" : "Insufficient evidence"}
                        </State>
                      </td>
                      <td data-label="Evidence">{r.candidate_evidence ?? r.next_action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="muted small">Open this candidate from a job application to compare evidence with the job requirements.</p>
          )}
        </section>

        <section className="panel stack" style={{ ...gap(12) }}>
          <h2>Verified skills ({verified.length})</h2>
          {verified.length === 0 ? (
            <p className="muted">This candidate has no verified skills yet. Claimed skills below are self-declared.</p>
          ) : (
            verified.map((v) => <EvidenceDecision key={v.decision_id ?? v.skill_id} item={v} />)
          )}
          {otherDecisions.length > 0 && (
            <details>
              <summary>Other verification decisions ({otherDecisions.length})</summary>
              {otherDecisions.map((v) => (
                <p key={v.decision_id ?? v.skill_id} className="small">
                  <strong>{v.name}</strong> · {statusText(v.status)} — {v.explanation}
                </p>
              ))}
            </details>
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Claimed skills ({c.claimed.length}) — SELF-DECLARED</h2>
          <p className="small muted">These are the candidate's own claims. They are not verified.</p>
          {c.claimed.length === 0 ? (
            <p className="muted">No claimed skills.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Skill</th>
                  <th>Claimed level</th>
                  <th>Years</th>
                  <th>Where used</th>
                  <th>Label</th>
                </tr>
              </thead>
              <tbody>
                {c.claimed.map((k) => (
                  <tr key={k.skill_id}>
                    <td data-label="Skill">{k.name}</td>
                    <td data-label="Claimed level">{claimedLevelText(k.claimed_level)}</td>
                    <td data-label="Years">{k.years_experience ?? "—"}</td>
                    <td data-label="Where used">{k.experience_note ?? "—"}</td>
                    <td data-label="Label"><State tone="line">SELF-DECLARED</State></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Projects and reviews ({c.projects.length})</h2>
          {c.projects.length === 0 ? (
            <p className="muted">No submitted projects.</p>
          ) : (
            c.projects.map((proj) => (
              <article key={proj.id} className="panel stack" style={gap(8)}>
                <div className="spread">
                  <div>
                    <strong>{proj.title}</strong>
                    <p className="small muted">
                      {projectTypeLabels[proj.project_type ?? "other"] ?? proj.project_type} · submitted {date(proj.submitted_at)} ·{" "}
                      {proj.skills?.map((sk) => sk.name).join(", ") || "No skills linked"}
                    </p>
                  </div>
                  <State tone={proj.latest_review?.decision === "verified" ? "teal" : proj.latest_review ? "line" : "plain"}>
                    {proj.latest_review ? outcomeText(proj.latest_review.decision) : "Not reviewed"}
                  </State>
                </div>
                {proj.problem && <p>{proj.problem}</p>}
                {proj.personal_contribution && (
                  <p className="small"><strong>Individual contribution:</strong> {proj.personal_contribution}</p>
                )}
                <p className="small muted">
                  Technologies: {proj.technologies?.join(", ") || "—"}
                  {proj.files?.length ? ` · Files: ${proj.files.map((f) => f.name + (f.is_contribution ? "" : " (team)")).join(", ")}` : ""}
                </p>
                <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
                  {proj.repository_url && <a className="text-link small" href={proj.repository_url} target="_blank" rel="noreferrer">Repository</a>}
                  {proj.live_url && <a className="text-link small" href={proj.live_url} target="_blank" rel="noreferrer">Live demo</a>}
                  {proj.documentation_url && <a className="text-link small" href={proj.documentation_url} target="_blank" rel="noreferrer">Documentation</a>}
                  {proj.video_url && <a className="text-link small" href={proj.video_url} target="_blank" rel="noreferrer">Demo video</a>}
                </div>
                <p className="small muted">Links are supplied by the candidate. HI Skill has not tested the live project unless a review says so.</p>
                {proj.analysis && (
                  <p className="small"><strong>Document analysis:</strong> {proj.analysis.summary}</p>
                )}
                {proj.latest_review && (
                  <div className="small">
                    <strong>Reviewer decision:</strong> {outcomeText(proj.latest_review.decision)} · {levelText(proj.latest_review.demonstrated_level)}
                    <p>{proj.latest_review.feedback}</p>
                    {(proj.latest_review.criteria_met?.length ?? 0) > 0 && <p>Criteria met: {proj.latest_review.criteria_met!.join(" | ")}</p>}
                    {(proj.latest_review.criteria_missed?.length ?? 0) > 0 && <p>Criteria missed: {proj.latest_review.criteria_missed!.join(" | ")}</p>}
                  </div>
                )}
              </article>
            ))
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Practical task results ({c.practical.length})</h2>
          {c.practical.length === 0 ? (
            <p className="muted">No practical submissions.</p>
          ) : (
            c.practical.map((practical) => (
              <article key={practical.submission_id} className="panel stack" style={gap(8)}>
                <div className="spread">
                  <div>
                    <strong>{practical.task_title}</strong>
                    <p className="small muted">
                      {practical.skill} · {taskTypeLabels[practical.task_type ?? "other"] ?? practical.task_type} · submitted {date(practical.submitted_at)}
                      {practical.evaluated_at ? ` · evaluated ${date(practical.evaluated_at)}` : ""}
                      {practical.evaluation_method ? ` · ${practical.evaluation_method}` : ""}
                    </p>
                  </div>
                  <State tone={practical.outcome === "passed" ? "teal" : practical.outcome ? "line" : "plain"}>
                    {practical.outcome ? `${outcomeText(practical.outcome)}${practical.score != null ? ` · ${practical.score}%` : ""}` : practical.status}
                  </State>
                </div>
                {practical.feedback && <p>{practical.feedback}</p>}
                {(practical.rubric_result?.length ?? 0) > 0 && (
                  <ul>
                    {practical.rubric_result.map((r) => (
                      <li key={r.criterion} className="small">
                        <strong>{r.criterion}:</strong> {r.met ? "met" : "not met"} · {r.points}/10 — {r.comment}
                      </li>
                    ))}
                  </ul>
                )}
                {practical.submission_url && (
                  <a className="text-link small" href={practical.submission_url} target="_blank" rel="noreferrer">Submitted work link</a>
                )}
              </article>
            ))
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Assessment history ({c.assessments.length})</h2>
          {c.assessments.length === 0 ? (
            <p className="muted">No graded assessments completed.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Assessment</th>
                  <th>Submitted</th>
                  <th>Score</th>
                  <th>Skill results</th>
                </tr>
              </thead>
              <tbody>
                {c.assessments.map((a) => (
                  <tr key={a.attempt_id}>
                    <td data-label="Assessment">{a.title}</td>
                    <td data-label="Submitted">{dateTime(a.submitted_at)}</td>
                    <td data-label="Score">{a.score ?? "—"}/{a.max_score ?? "—"}{a.result?.total?.percent != null ? ` (${a.result.total.percent}%)` : ""}</td>
                    <td data-label="Skill results">
                      {(a.result?.skills ?? [])
                        .map((s) => `${s.label ?? "Skill"}: ${s.percent != null ? s.percent + "%" : "insufficient"}${s.level != null ? " (level " + s.level + ")" : ""}`)
                        .join("; ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="grid-2">
          <form className="panel form" onSubmit={submitReview}>
            <h2>Record evaluation feedback</h2>
            <SelectField
              label="Decision"
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              options={[
                ["none", "No stage change"],
                ["shortlisted", "Shortlist"],
                ["interview", "Move to interview"],
                ["hold", "Hold"],
                ["not_selected", "Not selected"],
                ["hired", "Record as hired"],
              ]}
            />
            <TextArea label="Structured feedback" rows={4} maxLength={4000} value={feedback} onChange={(e) => setFeedback(e.target.value)} hint="What evidence supports this decision?" />
            <TextField label="Strengths (comma separated)" optional value={strengths} onChange={(e) => setStrengths(e.target.value)} />
            <TextField label="Concerns or missing evidence (comma separated)" optional value={concerns} onChange={(e) => setConcerns(e.target.value)} />
            {(formError || review.error) && <Notice tone="error">{formError ?? review.error?.message}</Notice>}
            {review.isSuccess && <Notice tone="success">Feedback saved and audited.</Notice>}
            <Submit pending={review.isPending}>Save feedback</Submit>
          </form>

          <form className="panel form" onSubmit={submitRequest}>
            <h2>Request more evidence</h2>
            <SelectField
              label="Request type"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              options={[
                ["evidence", "Request more evidence"],
                ["practical_task", "Assign a practical task"],
              ]}
            />
            <SelectField
              label="Skill"
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
              options={[["", "Any skill"], ...uniqueSkills.map((s) => [s.id, s.name] as [string, string])]}
            />
            {kind === "practical_task" && (
              <SelectField
                label="Practical task"
                value={taskRef}
                onChange={(e) => setTaskRef(e.target.value)}
                options={[["", "Choose a published task"], ...(tasks.data ?? []).map((t) => [t.id, `${t.title} (${taskTypeLabels[t.task_type] ?? t.task_type})`] as [string, string])]}
              />
            )}
            <TextArea label="Message to candidate" rows={4} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} />
            {(formError || request.error) && <Notice tone="error">{formError ?? request.error?.message}</Notice>}
            {request.isSuccess && <Notice tone="success">Request sent to the candidate.</Notice>}
            <Submit pending={request.isPending}>Send request</Submit>
          </form>
        </div>

        <section className="panel stack" style={gap(10)}>
          <h2>Your feedback history</h2>
          {c.reviews.length === 0 ? (
            <p className="muted">No feedback from your company yet.</p>
          ) : (
            <div className="list">
              {c.reviews.map((r) => (
                <div key={r.id} className="list-item">
                  <div>
                    <strong>{r.decision.replaceAll("_", " ")}</strong>
                    <p className="small muted">{dateTime(r.created_at)}</p>
                    {r.feedback && <p>{r.feedback}</p>}
                    {r.strengths.length > 0 && <p className="small">Strengths: {r.strengths.join(", ")}</p>}
                    {r.concerns.length > 0 && <p className="small">Concerns: {r.concerns.join(", ")}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
          <h2>Evidence requests</h2>
          {c.requests.length === 0 ? (
            <p className="muted">No requests sent yet.</p>
          ) : (
            <div className="list">
              {c.requests.map((r) => (
                <div key={r.id} className="list-item">
                  <div>
                    <strong>{r.kind === "practical_task" ? "Practical task assigned" : "Evidence requested"}</strong>
                    <p>{r.message}</p>
                    <p className="small muted">{dateTime(r.created_at)}{r.responded_at ? ` · answered ${dateTime(r.responded_at)}` : ""}</p>
                    {r.response_note && <p className="small">Candidate note: {r.response_note}</p>}
                  </div>
                  <State tone={r.status === "open" ? "line" : "teal"}>{r.status}</State>
                </div>
              ))}
            </div>
          )}
        </section>

        <p className="small muted">
          Decisions are based on job-relevant evidence only. College, gender, caste, religion, family background and
          photographs are not used in scoring or ranking. AI does not make final hiring decisions.
        </p>
      </div>
    </>
  )
}

function EvidenceDecision({ item }: { item: VerificationItem }) {
  return (
    <article className="stack" style={gap(8)}>
      <div className="spread">
        <div>
          <strong>{item.name}</strong> <span className="muted">· {levelText(item.level)}</span>
          <p className="small muted">
            {evidenceTypeText(item.evidence_type)} · {item.method ?? "—"} · rubric {item.rubric_version ?? "v1"} · {date(item.created_at)}
          </p>
        </div>
        <State tone={statusTone(item.status)}>{statusText(item.status)}</State>
      </div>
      <p>{item.explanation}</p>
      {(item.criteria_met?.length ?? 0) > 0 && (
        <p className="small"><strong>Criteria achieved:</strong> {item.criteria_met!.join(" | ")}</p>
      )}
      {(item.criteria_missed?.length ?? 0) > 0 && (
        <p className="small"><strong>Criteria not achieved:</strong> {item.criteria_missed!.join(" | ")}</p>
      )}
      {item.limitations && <p className="small muted"><strong>Limitations:</strong> {item.limitations}</p>}
      <details>
        <summary>View verification evidence</summary>
        <ul className="small">
          {(item.evidence_history ?? []).map((h) => (
            <li key={h.id ?? h.title + String(h.created_at)}>
              {dateTime(h.evaluated_at ?? h.submitted_at)} · {evidenceTypeText(h.evidence_type)} · <strong>{h.title}</strong> ·{" "}
              {outcomeText(h.outcome)}{h.score != null ? ` · ${h.score}%` : ""}
              {h.feedback ? ` — ${h.feedback}` : ""}
            </li>
          ))}
          {(item.evidence_history ?? []).length === 0 && <li>No separate evidence records.</li>}
        </ul>
      </details>
    </article>
  )
}

type CompareRow = {
  rank: number
  student_id: string
  display_name: string
  required_total: number
  required_met: number
  required_insufficient: number
  practical_passed: number
  practical_evaluated: number
  projects_reviewed: number
  assessments_completed: number
  evidence_types: number
  verified_skills: number
  explanation: string
}

export function RecruiterCompare() {
  const [params] = useSearchParams()
  const jobId = params.get("job") ?? ""
  const students = (params.get("students") ?? "").split(",").filter(Boolean)
  const q = useQuery({
    queryKey: ["recruiter-compare", jobId, students.slice().sort().join(",")],
    enabled: !!jobId && students.length >= 2,
    queryFn: () =>
      callRpc<{ job_id: string; candidates: CompareRow[]; ranking_rule: string }>(
        "recruiter_compare_candidates",
        { p_students: students, p_job: jobId },
      ),
  })
  if (!jobId || students.length < 2)
    return (
      <>
        <PageHead title="Compare candidates" back={{ to: "/recruiter/candidates", label: "Applicants" }} />
        <Empty title="Pick at least two candidates for the same job" action={<Button asChild><Link to="/recruiter/candidates">Open applicants</Link></Button>} />
      </>
    )
  if (q.isLoading) return <Loading rows={3} />
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />
  const data = q.data!
  return (
    <>
      <PageHead
        title="Compare candidates"
        intro="Explainable comparison on job-relevant evidence only. The rank shows evidence coverage, not a hiring decision."
        back={{ to: "/recruiter/candidates", label: "Applicants" }}
      />
      <div className="stack" style={gap(16)}>
        <Notice title="How candidates are ranked">
          <p>{data.ranking_rule}</p>
          <p className="small muted">
            Fields used: job-required skills, verified skill levels, practical tasks passed, projects reviewed and
            assessments completed. College, gender, caste, religion, family background and photographs are excluded.
          </p>
        </Notice>
        <section className="panel">
          <table className="table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Candidate</th>
                <th>Required skills met</th>
                <th>Insufficient required evidence</th>
                <th>Practical passed</th>
                <th>Projects reviewed</th>
                <th>Assessments completed</th>
                <th>Verified skills</th>
                <th>Why this rank</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.candidates.map((c) => (
                <tr key={c.student_id}>
                  <td data-label="Rank"><strong>{c.rank}</strong></td>
                  <td data-label="Candidate">{c.display_name}</td>
                  <td data-label="Required skills met">{c.required_met} of {c.required_total}</td>
                  <td data-label="Insufficient required evidence">{c.required_insufficient}</td>
                  <td data-label="Practical passed">{c.practical_passed} of {c.practical_evaluated}</td>
                  <td data-label="Projects reviewed">{c.projects_reviewed}</td>
                  <td data-label="Assessments completed">{c.assessments_completed}</td>
                  <td data-label="Verified skills">{c.verified_skills}</td>
                  <td data-label="Why this rank">{c.explanation}</td>
                  <td>
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/recruiter/candidates/${c.student_id}?job=${jobId}`}>Open evidence</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="small muted">Comparison checks are stored in the fairness audit log with the fields used.</p>
      </div>
    </>
  )
}
