import { useState, type FormEvent } from "react"
import { Link } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { date, dateTime } from "@/lib/format"
import { explain } from "@/lib/supabase"
import {
  callRpc,
  edb,
  levelText,
  outcomeText,
  statusText,
  statusTone,
  taskTypeHints,
  taskTypeLabels,
  usePortfolio,
  type PracticalSubmission,
  type RubricCriterion,
} from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, State, Submit, TextArea, TextField } from "@/ui"

type Task = {
  id: string
  title: string
  description: string
  skill_id: string
  task_type: string
  requirements: string
  expected_outcome: string
  constraints: string | null
  time_limit_minutes: number | null
  rubric: { criterion: string }[] | string[]
  required_evidence: string
  scoring_criteria: string | null
  target_level: number
  pass_percent: number
  rubric_version: string
  skills?: { name?: string } | null
}

type RequestRow = {
  id: string
  job_id: string | null
  skill_id: string | null
  kind: string
  message: string
  status: string
  response_note: string | null
  created_at: string
  responded_at: string | null
}

function rubricNames(rubric: Task["rubric"]): string[] {
  if (!Array.isArray(rubric)) return []
  return rubric.map((item) =>
    typeof item === "string" ? item : (item as { criterion?: string }).criterion ?? "",
  ).filter(Boolean)
}

function useTasks() {
  return useQuery({
    queryKey: ["practical-tasks"],
    queryFn: async () => {
      const { data, error } = await edb
        .from("practical_tasks")
        .select(
          "id,title,description,skill_id,task_type,requirements,expected_outcome,constraints," +
            "time_limit_minutes,rubric,required_evidence,scoring_criteria,target_level," +
            "pass_percent,rubric_version,skills(name)",
        )
        .eq("status", "published")
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return (data ?? []) as Task[]
    },
  })
}

function useMySubmissions() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["practical-submissions", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await edb
        .from("practical_task_submissions")
        .select(
          "id,task_id,content,submission_url,status,outcome,score,rubric_result,feedback," +
            "strengths,improvements,evaluation_method,rubric_version,created_at,evaluated_at",
        )
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return (data ?? []) as Record<string, unknown>[]
    },
  })
}

function useRequests() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["evidence-requests", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await edb
        .from("evidence_requests")
        .select("id,job_id,skill_id,kind,message,status,response_note,created_at,responded_at")
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return (data ?? []) as RequestRow[]
    },
  })
}

export function StudentPractical() {
  const { session } = useAuth()
  const qc = useQueryClient()
  const tasks = useTasks()
  const submissions = useMySubmissions()
  const requests = useRequests()
  const portfolio = usePortfolio()
  const [openId, setOpenId] = useState<string | null>(null)
  const [content, setContent] = useState("")
  const [url, setUrl] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["practical-submissions"] })
    qc.invalidateQueries({ queryKey: ["evidence-portfolio"] })
    qc.invalidateQueries({ queryKey: ["evidence"] })
  }
  const submit = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await edb.from("practical_task_submissions").insert({
        task_id: taskId,
        student_id: session!.user.id,
        content: content.trim(),
        submission_url: url.trim() || null,
      })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      setOpenId(null)
      setContent("")
      setUrl("")
      setFormError(null)
      invalidate()
    },
  })
  const evaluate = useMutation({
    mutationFn: (submissionId: string) =>
      api<{ outcome: string; score: number }>("/evidence/evaluate", {
        method: "POST",
        body: JSON.stringify({ submission_id: submissionId }),
      }),
    onSuccess: invalidate,
  })
  const respond = useMutation({
    mutationFn: (id: string) =>
      callRpc<void>("respond_evidence_request", { p_request: id, p_note: notes[id] ?? "" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["evidence-requests"] })
    },
  })
  const latestByTask = new Map<string, Record<string, unknown>>()
  for (const s of submissions.data ?? []) {
    if (!latestByTask.has(String(s.task_id))) latestByTask.set(String(s.task_id), s)
  }
  const submissionsList: PracticalSubmission[] = (portfolio.data?.practical ?? [])

  function start(taskId: string) {
    setOpenId(openId === taskId ? null : taskId)
    setContent("")
    setUrl("")
    setFormError(null)
  }
  function send(e: FormEvent, taskId: string) {
    e.preventDefault()
    if (content.trim().length < 10) {
      setFormError("Write your actual work in at least 10 characters.")
      return
    }
    if (url.trim() && !/^https:\/\//.test(url.trim())) {
      setFormError("The link must start with https://.")
      return
    }
    setFormError(null)
    submit.mutate(taskId)
  }

  return (
    <>
      <PageHead
        title="Practical tasks"
        intro="Demonstrate a skill with real work. Each task has a written rubric. AI evaluation is used when Ollama is configured; otherwise an administrator reviews it."
        actions={
          <Button asChild variant="outline">
            <Link to="/student/verified">Verified skills</Link>
          </Button>
        }
      />
      <div className="stack" style={gap(20)}>
        {evaluate.error && (
          <Notice tone="error" title="AI evaluation did not complete">
            <p>{evaluate.error.message}</p>
            <p className="small">
              Your submission is saved. An administrator can evaluate it against the rubric, or you can try again
              after AI is available.
            </p>
          </Notice>
        )}
        {evaluate.isSuccess && (
          <Notice tone="success">
            Evaluation saved: {evaluate.data.outcome.replaceAll("_", " ")} · {evaluate.data.score}%.
          </Notice>
        )}

        {(requests.data ?? []).length > 0 && (
          <section className="panel stack" style={gap(12)}>
            <h2>Requests from employers</h2>
            <p className="small muted">
              An employer can ask for more evidence after you apply. Answering does not change your verification
              automatically; submit real work in the relevant task or assessment.
            </p>
            {requests.data!.map((r) => (
              <div key={r.id} className="list-item">
                <div>
                  <strong>{r.kind === "evidence" ? "More evidence requested" : r.kind === "practical_task" ? "Practical task assigned" : "Assessment assigned"}</strong>
                  <p>{r.message}</p>
                  <p className="small muted">{dateTime(r.created_at)} · {r.status}</p>
                  {r.response_note && <p className="small">Your note: {r.response_note}</p>}
                  {r.status === "open" && (
                    <div className="row" style={{ ...gap(8), marginTop: 8, flexWrap: "wrap" }}>
                      <input
                        className="input"
                        placeholder="Add a short note (optional)"
                        value={notes[r.id] ?? ""}
                        onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                        maxLength={1500}
                      />
                      <Button size="sm" disabled={respond.isPending} onClick={() => respond.mutate(r.id)}>
                        Mark as answered
                      </Button>
                    </div>
                  )}
                </div>
                <State tone={r.status === "open" ? "line" : "teal"}>{r.status}</State>
              </div>
            ))}
            {respond.error && <Notice tone="error">{respond.error.message}</Notice>}
          </section>
        )}

        <section className="stack" style={gap(14)}>
          <h2>Available practical tasks</h2>
          {tasks.isLoading ? (
            <Loading rows={3} />
          ) : tasks.error ? (
            <LoadError error={tasks.error} retry={() => tasks.refetch()} />
          ) : (tasks.data ?? []).length === 0 ? (
            <section className="panel">
              <Empty title="No practical tasks are published yet">
                Check back later, or use assessments and projects as evidence.
              </Empty>
            </section>
          ) : (
            tasks.data!.map((task) => {
              const mine = (submissions.data ?? []).filter((s) => s.task_id === task.id)
              const latest = latestByTask.get(task.id)
              const criteria = rubricNames(task.rubric)
              return (
                <article key={task.id} className="panel stack" style={gap(10)}>
                  <div className="spread">
                    <div>
                      <h3>{task.title}</h3>
                      <p className="small muted">
                        {task.skills?.name ?? "Skill"} · {taskTypeLabels[task.task_type] ?? task.task_type} ·
                        target level {levelText(task.target_level)} · rubric {task.rubric_version}
                      </p>
                    </div>
                    <State tone={latest?.outcome === "passed" ? "teal" : latest ? "line" : "plain"}>
                      {latest ? outcomeText(String(latest.outcome ?? latest.status ?? "")) : "Not attempted"}
                    </State>
                  </div>
                  <p>{task.description}</p>
                  <dl className="facts">
                    <dt>Requirements</dt>
                    <dd>{task.requirements}</dd>
                    <dt>Expected outcome</dt>
                    <dd>{task.expected_outcome}</dd>
                    {task.constraints && (
                      <>
                        <dt>Constraints</dt>
                        <dd>{task.constraints}</dd>
                      </>
                    )}
                    {task.time_limit_minutes && (
                      <>
                        <dt>Suggested time</dt>
                        <dd>{task.time_limit_minutes} minutes</dd>
                      </>
                    )}
                    <dt>Required evidence</dt>
                    <dd>{task.required_evidence}</dd>
                    {task.scoring_criteria && (
                      <>
                        <dt>Scoring criteria</dt>
                        <dd>{task.scoring_criteria}</dd>
                      </>
                    )}
                  </dl>
                  <div>
                    <strong className="small">Rubric criteria</strong>
                    <ol>
                      {criteria.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ol>
                  </div>
                  <p className="small muted">{taskTypeHints[task.task_type] ?? "Submit your actual work against the rubric."}</p>
                  <div className="row">
                    <Button size="sm" onClick={() => start(task.id)}>
                      {openId === task.id ? "Close submission form" : mine.length ? "Submit a new attempt" : "Submit work"}
                    </Button>
                  </div>
                  {openId === task.id && (
                    <form className="form" onSubmit={(e) => send(e, task.id)} noValidate>
                      <TextArea
                        label="Your work"
                        rows={8}
                        required
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        maxLength={20000}
                        hint="Paste your code, queries, analysis, write-up or a link plus an explanation. Do not include personal details you do not want an evaluator to see."
                      />
                      <TextField
                        label="Work link"
                        optional
                        inputMode="url"
                        placeholder="https://"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        maxLength={300}
                      />
                      {(formError || submit.error) && <Notice tone="error">{formError ?? submit.error?.message}</Notice>}
                      <div className="row">
                        <Submit pending={submit.isPending}>Submit for evaluation</Submit>
                        <Button type="button" variant="ghost" onClick={() => setOpenId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                  {mine.length > 0 && (
                    <details>
                      <summary>My attempts ({mine.length})</summary>
                      {mine.map((s) => (
                        <SubmissionView key={String(s.id)} s={s} onEvaluate={() => evaluate.mutate(String(s.id))} pending={evaluate.isPending} />
                      ))}
                    </details>
                  )}
                </article>
              )
            })
          )}
        </section>

        <section className="stack" style={gap(12)}>
          <h2>Practical results and feedback</h2>
          {submissionsList.length === 0 ? (
            <section className="panel"><p className="muted">No evaluated practical submissions yet.</p></section>
          ) : (
            submissionsList.map((s) => (
              <article key={s.submission_id} className="panel stack" style={gap(8)}>
                <div className="spread">
                  <div>
                    <strong>{s.task_title}</strong>
                    <p className="small muted">
                      {s.skill} · submitted {date(s.submitted_at)}
                      {s.evaluated_at ? ` · evaluated ${date(s.evaluated_at)}` : ""}
                      {s.evaluation_method ? ` · ${s.evaluation_method}` : ""}
                    </p>
                  </div>
                  <State tone={s.outcome === "passed" ? "teal" : s.outcome ? "line" : "plain"}>
                    {s.outcome ? `${outcomeText(s.outcome)}${s.score != null ? ` · ${s.score}%` : ""}` : s.status}
                  </State>
                </div>
                {s.feedback && <p>{s.feedback}</p>}
                {(s.rubric_result?.length ?? 0) > 0 && (
                  <div className="list">
                    {s.rubric_result.map((c) => (
                      <div key={c.criterion} className="list-item">
                        <div>
                          <strong>{c.criterion}</strong>
                          <p className="small muted">{c.comment}</p>
                        </div>
                        <State tone={c.met ? "teal" : "plain"}>{c.met ? "Met" : "Not met"} · {c.points}/10</State>
                      </div>
                    ))}
                  </div>
                )}
                {(s.strengths?.length ?? 0) > 0 && (
                  <p className="small"><strong>Strengths:</strong> {s.strengths.join("; ")}</p>
                )}
                {(s.improvements?.length ?? 0) > 0 && (
                  <p className="small"><strong>Improve:</strong> {s.improvements.join("; ")}</p>
                )}
              </article>
            ))
          )}
        </section>
        <p className="small muted">
          Uploading work does not pass a task by itself. A task passes only after rubric evaluation. For programming
          tasks, code is not run on the HI Skill server.
        </p>
      </div>
    </>
  )
}

function SubmissionView({
  s,
  onEvaluate,
  pending,
}: {
  s: Record<string, unknown>
  onEvaluate: () => void
  pending: boolean
}) {
  const rubric = (s.rubric_result ?? []) as RubricCriterion[]
  const status = String(s.status ?? "")
  return (
    <div className="list-item" style={{ marginTop: 10 }}>
      <div>
        <p className="small muted">
          {dateTime(String(s.created_at ?? ""))} · submitted · {String(s.content ?? "").slice(0, 200)}
        </p>
        {s.feedback ? <p>{String(s.feedback)}</p> : null}
        {rubric.length > 0 && (
          <ul>
            {rubric.map((c) => (
              <li key={c.criterion}>
                {c.criterion}: {c.met ? "met" : "not met"} · {c.points}/10 — {c.comment}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="column" style={gap(6)}>
        <State tone={statusTone(status === "evaluated" ? "verified" : "under_review")}>{statusText(status)}</State>
        {(status === "submitted" || status === "needs_review") && (
          <Button size="sm" variant="outline" disabled={pending} onClick={onEvaluate}>
            Evaluate with AI
          </Button>
        )}
      </div>
    </div>
  )
}
