import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { dateTime } from "@/lib/format"
import { explain, supabase } from "@/lib/supabase"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField } from "@/ui"

type Score = { score: number; max: number; percent: number; label: string; unanswered: number }
type Answer = {
  id: string
  prompt: string
  selected: string
  correct: boolean | null
  topic: string
  source: string
  location: string
  model: string
  checksum: string
  score: number
  max: number
}
type History = {
  id: string
  title: string
  mode: string
  submitted_at: string
  answers: Answer[]
  result: { total: Score; topics: Score[] }
}
type Report = {
  attempts: History[]
  skills: {
    id: string
    name: string
    level: number | null
    answered: number
    minimum: number | null
    label: string
    recommendation: string
    attempt: string
  }[]
  domains: Record<string, { correct: number; answered: number; total: number }>
  job: null | {
    title: string
    measured: number
    required: number
    met: number
    percent: number | null
    requirements: {
      name: string
      requirement: string
      actual: number | null
      minimum: number
      status: string
      recommendation: string
    }[]
  }
}
type Exam = {
  id: string
  title: string
  languages: string[]
  duration_minutes: number
  question_count: number
  available: boolean
  reason: string | null
  open_attempt_id: string | null
  min_items_for_level: number
  instructions: string | null
  level_bands: Record<string, number>
  negative_fraction: number
}
type State = {
  title: string
  status: string
  remaining_seconds: number
  items: { question_id: string; prompt: string; options: { id: string; text: string }[] }[]
  answers: Record<string, { response: { choice: string[] } | null }>
}

const empty = "No assessment data available yet."
function useReport(job = "") {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["assessment-report", session?.user.id, job],
    queryFn: () => api<Report>("/assessments/report" + (job ? "?job_id=" + job : "")),
    retry: false,
  })
}

export function AssessmentSummary({ skillId }: { skillId?: string }) {
  const report = useReport()
  const skill = report.data?.skills.find((s) => s.id === skillId)
  const latest = report.data?.attempts[0]
  return (
    <div className="stack" style={gap(10)}>
      {report.isLoading ? (
        <Loading rows={1} />
      ) : report.error ? (
        <LoadError error={report.error} retry={() => report.refetch()} />
      ) : skillId ? (
        <p>{skill ? skill.label + " · " + skill.answered + " answered" : empty}</p>
      ) : (
        <p>{latest ? latest.title + " · " + latest.result.total.percent + "% · " + latest.mode : empty}</p>
      )}
      <Link className="text-link" to="/student/assessments">
        Assessments and reports
      </Link>
    </div>
  )
}

export function Assessments() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const cache = useQueryClient()
  const [job, setJob] = useState("")
  const report = useReport(job)
  const catalog = useQuery({
    queryKey: ["assessment-catalog", session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("student_assessment_catalog")
      if (error) throw new Error(explain(error))
      return data as unknown as Exam[]
    },
  })
  const jobs = useQuery({
    queryKey: ["assessment-jobs", session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("jobs")
        .select("id,title,companies!inner(name,status,data_origin)")
        .eq("status", "confirmed")
        .is("paused_at", null)
        .eq("data_origin", "live")
        .eq("companies.status", "verified")
        .eq("companies.data_origin", "live")
        .or("closes_at.is.null,closes_at.gte.today")
        .order("title")
      if (error) throw new Error(explain(error))
      return data
    },
  })
  const start = useMutation({
    mutationFn: async (exam: Exam) => {
      if (exam.open_attempt_id) return exam.open_attempt_id
      const { data, error } = await supabase.rpc("start_graded_attempt", {
        p_assessment: exam.id,
        p_language: exam.languages[0],
      })
      if (error || !data) throw new Error(explain(error))
      return data
    },
    onSuccess: (id) => {
      void cache.invalidateQueries({ queryKey: ["assessment-catalog"] })
      navigate("/student/assessments/" + id)
    },
  })
  const download = useMutation({
    mutationFn: async () => {
      const pdf = await api<Blob>("/assessments/report?pdf=true" + (job ? "&job_id=" + job : ""))
      const a = document.createElement("a")
      a.href = URL.createObjectURL(pdf)
      a.download = "HI-Skill-assessment.pdf"
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    },
  })
  const data = report.data
  const match = data?.job
  return (
    <>
      <PageHead title="Assessments" intro="Reviewed exams, your evidence and job requirements." />
      <div className="stack" style={gap(22)}>
        <section className="panel stack" style={gap(16)}>
          <h2>Available exams</h2>
          {start.error && <Notice tone="error">{start.error.message}</Notice>}
          {catalog.isLoading ? (
            <Loading />
          ) : catalog.error ? (
            <LoadError error={catalog.error} retry={() => catalog.refetch()} />
          ) : !catalog.data?.length ? (
            <p>No approved exams available.</p>
          ) : (
            catalog.data.map((exam) => (
              <div className="spread" key={exam.id}>
                <div>
                  <strong>{exam.title}</strong>
                  <p>
                    {exam.question_count} questions · {exam.duration_minutes} minutes ·{" "}
                    {exam.min_items_for_level} answers per skill for a level
                  </p>
                  <p className="small muted">
                    Level thresholds{" "}
                    {Object.entries(exam.level_bands)
                      .map(([k, v]) => k + " at " + v + "%")
                      .join(", ")}{" "}
                    · Wrong answer penalty {exam.negative_fraction * 100}% of marks
                  </p>
                  {exam.instructions && <p>{exam.instructions}</p>}
                  {!exam.available && !exam.open_attempt_id && <p>{exam.reason?.replaceAll("_", " ")}</p>}
                </div>
                <Button
                  disabled={start.isPending || (!exam.available && !exam.open_attempt_id)}
                  onClick={() => start.mutate(exam)}
                >
                  {exam.open_attempt_id ? "Resume" : "Start timed exam"}
                </Button>
              </div>
            ))
          )}
        </section>
        {report.isLoading ? (
          <Loading />
        ) : report.error ? (
          <LoadError error={report.error} retry={() => report.refetch()} />
        ) : !data?.attempts.length ? (
          <Empty title={empty} />
        ) : (
          <>
            <section className="panel stack" style={gap(14)}>
              <div className="spread">
                <h2>Skill evidence</h2>
                <Button disabled={download.isPending} onClick={() => download.mutate()}>
                  Download PDF
                </Button>
              </div>
              {download.error && <Notice tone="error">{download.error.message}</Notice>}
              <p className="small muted">
                Latest graded exam with enough answers per skill. Levels 3–4 are strong, 2 is developing, and
                0–1 need improvement. Practice does not establish a level.
              </p>
              {data.skills.map((s) => (
                <div key={s.id}>
                  <strong>
                    {s.name} · {s.label}
                    {s.level !== null && " · Level " + s.level}
                  </strong>
                  <p>{s.recommendation}</p>
                  <a className="text-link small" href={"#exam-" + s.attempt}>
                    {s.answered} answered · View evidence
                  </a>
                </div>
              ))}
              <h3>Graded performance</h3>
              {["Technical", "Aptitude", "Reasoning"].map((domain) => {
                const d = data.domains[domain]
                return (
                  <p key={domain}>
                    {domain} ·{" "}
                    {d?.answered
                      ? d.correct + " correct, " + d.answered + " answered of " + d.total
                      : "Insufficient evidence"}
                  </p>
                )
              })}
            </section>
            <section className="panel stack" style={gap(12)}>
              <h2>Job readiness</h2>
              {jobs.error ? (
                <LoadError error={jobs.error} retry={() => jobs.refetch()} />
              ) : (
                <SelectField
                  label="Live job"
                  value={job}
                  onChange={(e) => setJob(e.target.value)}
                  options={[
                    ["", "Choose a job"],
                    ...(jobs.data ?? []).map(
                      (j) => [j.id, j.title + " · " + j.companies.name] as [string, string],
                    ),
                  ]}
                />
              )}
              {match && (
                <>
                  <strong>
                    {match.percent === null
                      ? "Insufficient evidence"
                      : match.percent + "% match on measured requirements"}
                  </strong>
                  <p>
                    {match.met} met among {match.measured} measured of {match.required} required skills.
                    Unverified skills are excluded from the percentage.
                  </p>
                  {!match.requirements.length && <p>No skill requirements recorded.</p>}
                  {match.requirements.map((r) => (
                    <div key={r.name}>
                      <strong>
                        {r.name} · {r.status}
                      </strong>
                      <p>
                        {r.requirement} level {r.minimum} · Measured level {r.actual ?? "unverified"}
                      </p>
                      {r.recommendation && <p>{r.recommendation}</p>}
                    </div>
                  ))}
                </>
              )}
            </section>
            {data.attempts.map((a) => (
              <section id={"exam-" + a.id} key={a.id} className="panel stack" style={gap(12)}>
                <h2>
                  {a.title} · {a.result.total.percent}%
                </h2>
                <p>
                  {dateTime(a.submitted_at)} · {a.mode} · {a.result.total.score}/{a.result.total.max} marks ·{" "}
                  {a.result.total.unanswered} unanswered
                </p>
                {a.result.topics.map((t) => (
                  <p key={t.label}>
                    {t.label} · {t.score}/{t.max} ({t.percent}%)
                  </p>
                ))}
                <details>
                  <summary>Submitted answers and sources</summary>
                  {a.answers.map((item) => (
                    <div key={item.id} style={{ marginTop: 16 }}>
                      <strong>{item.prompt}</strong>
                      <p>
                        {item.selected || "Unanswered"} · {item.score}/{item.max}
                      </p>
                      <p className="small muted">
                        {item.source} · {item.location} · {item.model} · {item.id}
                      </p>
                    </div>
                  ))}
                </details>
              </section>
            ))}
          </>
        )}
      </div>
    </>
  )
}

export function ExamAttempt() {
  const { attemptId = "" } = useParams()
  const { session } = useAuth()
  const cache = useQueryClient()
  const navigate = useNavigate()
  const key = ["exam-state", session?.user.id, attemptId]
  const state = useQuery({
    queryKey: key,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("attempt_state", { p_attempt: attemptId })
      if (error) throw new Error(explain(error))
      return data as unknown as State
    },
  })
  const exam = state.data
  const [now, setNow] = useState(Date.now())
  const seconds = Math.max(0, (exam?.remaining_seconds ?? 0) - Math.floor((now - state.dataUpdatedAt) / 1000))
  const submit = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("submit_attempt", { p_attempt: attemptId })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      void cache.invalidateQueries()
      navigate("/student/assessments", { replace: true })
    },
  })
  const save = useMutation({
    mutationFn: async ({ id, choice }: { id: string; choice: string }) => {
      const { error } = await supabase.rpc("save_answer", {
        p_attempt: attemptId,
        p_question: id,
        p_response: { choice: [choice] },
        p_flagged: false,
      })
      if (error) throw new Error(explain(error))
      await state.refetch()
    },
  })
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])
  useEffect(() => {
    if (exam?.status === "in_progress" && seconds === 0 && !save.isPending && submit.isIdle) submit.mutate()
  }, [exam?.status, seconds, save.isPending, submit])
  if (state.isLoading) return <Loading />
  if (state.error || !exam) return <LoadError error={state.error} retry={() => state.refetch()} />
  if (exam.status !== "in_progress")
    return (
      <Link className="text-link" to="/student/assessments">
        Return to assessments and results
      </Link>
    )
  const busy = save.isPending || submit.isPending
  return (
    <>
      <PageHead
        title={exam.title}
        intro={
          Math.floor(seconds / 60) + " min " + (seconds % 60) + " sec remaining · Answers save automatically"
        }
      />
      <div className="stack" style={gap(18)}>
        {exam.items.map((q, i) => (
          <fieldset
            className="panel stack"
            style={gap(12)}
            key={q.question_id}
            disabled={busy || seconds === 0}
          >
            <strong>
              {i + 1}. {q.prompt}
            </strong>
            {q.options.map((o) => (
              <label className="row" key={o.id}>
                <input
                  type="radio"
                  name={q.question_id}
                  checked={exam.answers[q.question_id]?.response?.choice.includes(o.id) ?? false}
                  onChange={() => save.mutate({ id: q.question_id, choice: o.id })}
                />
                {o.text}
              </label>
            ))}
          </fieldset>
        ))}
        {(save.error || submit.error) && (
          <Notice tone="error">{(save.error || submit.error)?.message}</Notice>
        )}
        <Button
          disabled={busy || !!save.error}
          onClick={() => {
            if (window.confirm("Submit your saved answers for grading?")) submit.mutate()
          }}
        >
          Submit exam
        </Button>
      </div>
    </>
  )
}
