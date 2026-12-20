import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { dateTime } from "@/lib/format"
import { explain } from "@/lib/supabase"
import { useSkillLibrary } from "@/lib/skills"
import {
  callRpc,
  checkPracticalTask,
  edb,
  emptyPracticalTask,
  levelText,
  outcomeText,
  rubricFromText,
  rubricScore,
  taskTypeLabels,
  type PracticalTaskInput,
  type RubricCriterion,
} from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextArea, TextField } from "@/ui"

type AdminTask = {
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
  status: string
  skills?: { name?: string } | null
}

type AdminSubmission = {
  id: string
  task_id: string
  content: string
  submission_url: string | null
  status: string
  outcome: string | null
  score: number | null
  rubric_result: RubricCriterion[] | null
  feedback: string | null
  strengths: string[] | null
  improvements: string[] | null
  evaluation_method: string | null
  created_at: string
  evaluated_at: string | null
  practical_tasks:
    | {
        title: string
        rubric: { criterion: string }[] | string[]
        rubric_version: string
        target_level: number
        pass_percent: number
        skills?: { name?: string } | null
      }
    | null
}

function criteriaOf(rubric: AdminTask["rubric"]): string[] {
  if (!Array.isArray(rubric)) return []
  return rubric
    .map((item) => (typeof item === "string" ? item : (item as { criterion?: string }).criterion ?? ""))
    .filter(Boolean)
}

function nextVersion(version: string) {
  const n = Number(version.replace(/[^0-9]/g, ""))
  return `v${Number.isFinite(n) && n > 0 ? n + 1 : 2}`
}

function taskToInput(t: AdminTask): PracticalTaskInput {
  return {
    title: t.title,
    description: t.description,
    skill_id: t.skill_id,
    task_type: t.task_type,
    requirements: t.requirements,
    expected_outcome: t.expected_outcome,
    constraints: t.constraints ?? "",
    time_limit_minutes: t.time_limit_minutes != null ? String(t.time_limit_minutes) : "",
    rubric: criteriaOf(t.rubric).join("\n"),
    required_evidence: t.required_evidence,
    scoring_criteria: t.scoring_criteria ?? "",
    target_level: String(t.target_level),
    pass_percent: String(t.pass_percent),
    status: (t.status as PracticalTaskInput["status"]) ?? "draft",
  }
}

export function AdminPractical() {
  const qc = useQueryClient()
  const library = useSkillLibrary()
  const [tab, setTab] = useState<"tasks" | "submissions">("tasks")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [input, setInput] = useState<PracticalTaskInput>({ ...emptyPracticalTask })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<string | null>(null)

  const tasks = useQuery({
    queryKey: ["admin-practical-tasks"],
    queryFn: async () => {
      const { data, error } = await edb
        .from("practical_tasks")
        .select(
          "id,title,description,skill_id,task_type,requirements,expected_outcome,constraints," +
            "time_limit_minutes,rubric,required_evidence,scoring_criteria,target_level,pass_percent," +
            "rubric_version,status,skills(name)",
        )
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return (data ?? []) as AdminTask[]
    },
  })
  const submissions = useQuery({
    queryKey: ["admin-practical-submissions"],
    queryFn: async () => {
      const { data, error } = await edb
        .from("practical_task_submissions")
        .select(
          "id,task_id,content,submission_url,status,outcome,score,rubric_result,feedback," +
            "strengths,improvements,evaluation_method,created_at,evaluated_at," +
            "practical_tasks(title,rubric,rubric_version,target_level,pass_percent,skills(name))",
        )
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return (data ?? []) as AdminSubmission[]
    },
  })
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-practical-tasks"] })
    qc.invalidateQueries({ queryKey: ["admin-practical-submissions"] })
    qc.invalidateQueries({ queryKey: ["practical-tasks"] })
  }
  const save = useMutation({
    mutationFn: async (values: NonNullable<ReturnType<typeof checkPracticalTask>["values"]>) => {
      if (editingId) {
        const current = tasks.data?.find((t) => t.id === editingId)
        const { error } = await edb
          .from("practical_tasks")
          .update({ ...values, rubric_version: nextVersion(current?.rubric_version ?? "v1") })
          .eq("id", editingId)
        if (error) throw new Error(explain(error))
      } else {
        const { error } = await edb.from("practical_tasks").insert(values)
        if (error) throw new Error(explain(error))
      }
    },
    onSuccess: () => {
      setNotice(editingId ? "Practical task updated with a new rubric version." : "Practical task created.")
      setEditingId(null)
      setInput({ ...emptyPracticalTask })
      setErrors({})
      invalidate()
    },
  })
  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await edb.from("practical_tasks").update({ status }).eq("id", id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: invalidate,
  })

  function change(key: keyof PracticalTaskInput, value: string) {
    setInput((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: "" }))
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    const checked = checkPracticalTask(input)
    if (!checked.values) {
      setErrors(checked.errors)
      return
    }
    setErrors({})
    save.mutate(checked.values)
  }
  function startEdit(t: AdminTask) {
    setEditingId(t.id)
    setInput(taskToInput(t))
    setErrors({})
    setNotice(null)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }
  function resetForm() {
    setEditingId(null)
    setInput({ ...emptyPracticalTask })
    setErrors({})
  }

  const skillOptions: [string, string][] = [["", "Choose a skill"], ...(library.data?.skills ?? []).map((s) => [s.id, s.name] as [string, string])]

  return (
    <>
      <PageHead
        title="Practical tasks"
        intro="Create rubric-based practical tasks, publish them for students, and review submissions without seeing who submitted them."
      />
      <div className="stack" style={gap(18)}>
        <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
          <Button variant={tab === "tasks" ? "default" : "outline"} size="sm" onClick={() => setTab("tasks")}>
            Tasks ({tasks.data?.length ?? 0})
          </Button>
          <Button variant={tab === "submissions" ? "default" : "outline"} size="sm" onClick={() => setTab("submissions")}>
            Submissions for review ({submissions.data?.length ?? 0})
          </Button>
        </div>
        {notice && <Notice tone="success">{notice}</Notice>}
        {save.error && <Notice tone="error">{save.error.message}</Notice>}

        {tab === "tasks" && (
          <>
            <form className="panel form" onSubmit={submit} noValidate>
              <h2>{editingId ? "Edit practical task" : "New practical task"}</h2>
              <p className="small muted">
                Changing the rubric or requirements on an existing task increases the rubric version. The version is
                saved with every evaluation.
              </p>
              <div className="form-grid">
                <TextField className="span-2" label="Title" value={input.title} onChange={(e) => change("title", e.target.value)} error={errors.title} maxLength={140} />
                <TextArea className="span-2" label="Description" rows={3} value={input.description} onChange={(e) => change("description", e.target.value)} error={errors.description} maxLength={4000} />
                <SelectField label="Skill" value={input.skill_id} onChange={(e) => change("skill_id", e.target.value)} error={errors.skill_id} options={skillOptions} />
                <SelectField
                  label="Task type"
                  value={input.task_type}
                  onChange={(e) => change("task_type", e.target.value)}
                  error={errors.task_type}
                  options={Object.entries(taskTypeLabels)}
                />
                <SelectField
                  label="Target level"
                  value={input.target_level}
                  onChange={(e) => change("target_level", e.target.value)}
                  error={errors.target_level}
                  options={[
                    ["3", "3 · Beginner"],
                    ["4", "4 · Developing"],
                    ["5", "5 · Intermediate"],
                    ["6", "6 · Advanced"],
                  ]}
                />
                <TextField label="Pass percent" inputMode="numeric" value={input.pass_percent} onChange={(e) => change("pass_percent", e.target.value)} error={errors.pass_percent} />
                <TextField label="Time limit in minutes" optional inputMode="numeric" value={input.time_limit_minutes} onChange={(e) => change("time_limit_minutes", e.target.value)} error={errors.time_limit_minutes} />
                <SelectField
                  label="Status"
                  value={input.status}
                  onChange={(e) => change("status", e.target.value)}
                  options={[
                    ["draft", "Draft (hidden from students)"],
                    ["published", "Published (visible to students)"],
                    ["retired", "Retired"],
                  ]}
                />
                <TextArea className="span-2" label="Requirements" rows={3} value={input.requirements} onChange={(e) => change("requirements", e.target.value)} error={errors.requirements} maxLength={4000} />
                <TextArea className="span-2" label="Expected outcome" rows={2} value={input.expected_outcome} onChange={(e) => change("expected_outcome", e.target.value)} error={errors.expected_outcome} maxLength={2000} />
                <TextArea className="span-2" label="Constraints" optional rows={2} value={input.constraints} onChange={(e) => change("constraints", e.target.value)} error={errors.constraints} maxLength={2000} />
                <TextArea
                  className="span-2"
                  label="Rubric criteria"
                  rows={5}
                  value={input.rubric}
                  onChange={(e) => change("rubric", e.target.value)}
                  error={errors.rubric}
                  hint={`One criterion per line, 1 to 12 criteria. Each criterion is scored 0-10 by the evaluator. Parsed criteria: ${rubricFromText(input.rubric).length}`}
                />
                <TextArea className="span-2" label="Required evidence" rows={2} value={input.required_evidence} onChange={(e) => change("required_evidence", e.target.value)} error={errors.required_evidence} maxLength={2000} />
                <TextArea className="span-2" label="Scoring criteria" optional rows={2} value={input.scoring_criteria} onChange={(e) => change("scoring_criteria", e.target.value)} maxLength={2000} />
              </div>
              <div className="row">
                <Submit pending={save.isPending}>{editingId ? "Save changes" : "Create task"}</Submit>
                {editingId && (
                  <Button type="button" variant="ghost" onClick={resetForm}>
                    Cancel edit
                  </Button>
                )}
              </div>
            </form>

            {tasks.isLoading ? (
              <Loading rows={3} />
            ) : tasks.error ? (
              <LoadError error={tasks.error} retry={() => tasks.refetch()} />
            ) : (tasks.data ?? []).length === 0 ? (
              <section className="panel"><Empty title="No practical tasks yet">Create the first task above.</Empty></section>
            ) : (
              tasks.data!.map((t) => (
                <article key={t.id} className="panel stack" style={gap(10)}>
                  <div className="spread">
                    <div>
                      <h3>{t.title}</h3>
                      <p className="small muted">
                        {t.skills?.name ?? "Skill"} · {taskTypeLabels[t.task_type] ?? t.task_type} · target {levelText(t.target_level)} ·
                        pass {t.pass_percent}% · rubric {t.rubric_version}
                      </p>
                    </div>
                    <State tone={t.status === "published" ? "teal" : t.status === "retired" ? "plain" : "line"}>{t.status}</State>
                  </div>
                  <p>{t.description}</p>
                  <details>
                    <summary>Rubric and requirements</summary>
                    <p className="small"><strong>Requirements:</strong> {t.requirements}</p>
                    <p className="small"><strong>Expected outcome:</strong> {t.expected_outcome}</p>
                    {t.constraints && <p className="small"><strong>Constraints:</strong> {t.constraints}</p>}
                    <p className="small"><strong>Required evidence:</strong> {t.required_evidence}</p>
                    <ol className="small">
                      {criteriaOf(t.rubric).map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ol>
                  </details>
                  <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
                    <Button size="sm" variant="outline" onClick={() => startEdit(t)}>Edit</Button>
                    {t.status !== "published" && (
                      <Button size="sm" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: t.id, status: "published" })}>
                        Publish
                      </Button>
                    )}
                    {t.status === "published" && (
                      <Button size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: t.id, status: "retired" })}>
                        Retire
                      </Button>
                    )}
                  </div>
                </article>
              ))
            )}
          </>
        )}

        {tab === "submissions" && (
          <SubmissionsPanel
            submissions={submissions.data ?? []}
            loading={submissions.isLoading}
            error={submissions.error}
            retry={() => submissions.refetch()}
            onDone={invalidate}
          />
        )}
      </div>
    </>
  )
}

function SubmissionsPanel({
  submissions,
  loading,
  error,
  retry,
  onDone,
}: {
  submissions: AdminSubmission[]
  loading: boolean
  error: unknown
  retry: () => void
  onDone: () => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [filter, setFilter] = useState("all")
  const pending = submissions.filter((s) => s.status === "submitted" || s.status === "needs_review")
  const shown = submissions.filter((s) => (filter === "all" ? true : filter === "pending" ? s.status === "submitted" || s.status === "needs_review" : s.outcome === filter))
  if (loading) return <Loading rows={3} />
  if (error) return <LoadError error={error} retry={retry} />
  if (submissions.length === 0) return <section className="panel"><Empty title="No submissions yet">Student submissions appear here without student names or profiles.</Empty></section>
  return (
    <>
      <Notice title="Blind marking">
        Submissions are listed without student names, colleges or profiles. Evaluate only the submitted work against the
        task rubric. Do not open links to look for identity information.
      </Notice>
      <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
        <SelectField
          label="Show"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          options={[
            ["all", `All submissions (${submissions.length})`],
            ["pending", `Waiting for evaluation (${pending.length})`],
            ["passed", "Passed"],
            ["partially_passed", "Partially passed"],
            ["not_passed", "Not passed"],
          ]}
        />
      </div>
      {shown.map((s) => (
        <article key={s.id} className="panel stack" style={gap(10)}>
          <div className="spread">
            <div>
              <h3>{s.practical_tasks?.title ?? "Practical task"}</h3>
              <p className="small muted">
                {s.practical_tasks?.skills?.name ?? "Skill"} · rubric {s.practical_tasks?.rubric_version} · submitted{" "}
                {dateTime(s.created_at)} · attempt {s.id.slice(0, 8)}
              </p>
            </div>
            <State tone={s.outcome === "passed" ? "teal" : s.outcome ? "line" : "plain"}>
              {s.outcome ? `${outcomeText(s.outcome)}${s.score != null ? ` · ${s.score}%` : ""}` : s.status}
            </State>
          </div>
          <div className="panel" style={{ whiteSpace: "pre-wrap" }}>{s.content}</div>
          {s.submission_url && (
            <p className="small">
              Submitted link:{" "}
              <a className="text-link" href={s.submission_url} target="_blank" rel="noreferrer">
                {s.submission_url}
              </a>
            </p>
          )}
          {s.outcome && (
            <div className="small">
              <p><strong>Feedback:</strong> {s.feedback}</p>
              {(s.strengths ?? []).length > 0 && <p><strong>Strengths:</strong> {(s.strengths ?? []).join("; ")}</p>}
              {(s.improvements ?? []).length > 0 && <p><strong>Improve:</strong> {(s.improvements ?? []).join("; ")}</p>}
              {s.evaluation_method && <p className="muted">Method: {s.evaluation_method}</p>}
            </div>
          )}
          {(s.status === "submitted" || s.status === "needs_review") && (
            <>
              <div className="row">
                <Button size="sm" variant="outline" onClick={() => setOpenId(openId === s.id ? null : s.id)}>
                  {openId === s.id ? "Close rubric form" : "Evaluate against rubric"}
                </Button>
              </div>
              {openId === s.id && (
                <RubricForm
                  submission={s}
                  onDone={() => {
                    setOpenId(null)
                    onDone()
                  }}
                />
              )}
            </>
          )}
        </article>
      ))}
    </>
  )
}

function RubricForm({ submission, onDone }: { submission: AdminSubmission; onDone: () => void }) {
  const task = submission.practical_tasks
  const criteria = task ? criteriaOf(task.rubric) : []
  const pass = task?.pass_percent ?? 60
  const [points, setPoints] = useState<string[]>(criteria.map(() => "6"))
  const [comments, setComments] = useState<string[]>(criteria.map(() => ""))
  const [outcome, setOutcome] = useState("auto")
  const [feedback, setFeedback] = useState("")
  const [strengths, setStrengths] = useState("")
  const [improvements, setImprovements] = useState("")
  const [error, setError] = useState<string | null>(null)
  const result: RubricCriterion[] = criteria.map((criterion, i) => {
    const p = Number(points[i] || 0)
    return {
      criterion,
      points: p,
      met: p >= Math.ceil(pass / 10),
      comment: comments[i]?.trim() || (p >= Math.ceil(pass / 10) ? "Criterion met." : "Criterion not met."),
    }
  })
  const percent = rubricScore(result)
  const autoOutcome = percent >= pass ? "passed" : percent >= pass / 2 ? "partially_passed" : "not_passed"
  const finalOutcome = outcome === "auto" ? autoOutcome : outcome
  const mutation = useMutation({
    mutationFn: () =>
      callRpc<void>("admin_evaluate_submission", {
        p_submission: submission.id,
        p_outcome: finalOutcome,
        p_score: percent,
        p_rubric_result: result,
        p_feedback: feedback.trim(),
        p_strengths: strengths.split(",").map((s) => s.trim()).filter(Boolean),
        p_improvements: improvements.split(",").map((s) => s.trim()).filter(Boolean),
      }),
    onSuccess: onDone,
  })
  function send(e: FormEvent) {
    e.preventDefault()
    if (result.length === 0) return setError("This task has no rubric criteria. Edit the task and add criteria first.")
    if (feedback.trim().length < 10) return setError("Write feedback of at least 10 characters.")
    if (result.some((r) => !Number.isFinite(r.points) || r.points < 0 || r.points > 10)) return setError("Each criterion score must be from 0 to 10.")
    setError(null)
    mutation.mutate()
  }
  return (
    <form className="form" onSubmit={send} noValidate>
      <h4>Rubric evaluation (pass mark {pass}%)</h4>
      {result.map((r, i) => (
        <div key={r.criterion} className="form-grid">
          <div className="span-2">
            <strong className="small">{r.criterion}</strong>
          </div>
          <TextField
            label="Points (0-10)"
            inputMode="numeric"
            value={points[i] ?? ""}
            onChange={(e) => setPoints(points.map((p, idx) => (idx === i ? e.target.value : p)))}
          />
          <TextField
            label="Criterion comment"
            optional
            value={comments[i] ?? ""}
            onChange={(e) => setComments(comments.map((c, idx) => (idx === i ? e.target.value : c)))}
          />
        </div>
      ))}
      <p className="small">
        Rubric score: <strong>{percent}%</strong> and below/above pass mark ({pass}%) gives{" "}
        <strong>{outcomeText(autoOutcome)}</strong>.
      </p>
      <SelectField
        label="Outcome"
        value={outcome}
        onChange={(e) => setOutcome(e.target.value)}
        options={[
          ["auto", `Use rubric result (${outcomeText(autoOutcome)})`],
          ["passed", "Passed (human override, recorded)"],
          ["partially_passed", "Partially passed (human override, recorded)"],
          ["not_passed", "Not passed (human override, recorded)"],
        ]}
      />
      <TextArea label="Overall feedback" rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={4000} />
      <TextField label="Strengths (comma separated)" optional value={strengths} onChange={(e) => setStrengths(e.target.value)} />
      <TextField label="Improvements (comma separated)" optional value={improvements} onChange={(e) => setImprovements(e.target.value)} />
      {(error || mutation.error) && <Notice tone="error">{error ?? mutation.error?.message}</Notice>}
      <Submit pending={mutation.isPending}>Save evaluation</Submit>
    </form>
  )
}
