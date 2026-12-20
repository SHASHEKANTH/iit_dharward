import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronDown, ChevronRight, ClipboardList, Play, Plus, RotateCcw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextField } from "@/ui"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { date } from "@/lib/format"
import { useSkillLibrary } from "@/lib/skills"
import {
  checkTestForm,
  difficultyOptions,
  languageOptions,
  questionTypeOptions,
  scoreLabel,
  testStatus,
  type GenerationTask,
} from "@/lib/practice"

const PRACTICE_NOTE =
  "Practice tests are for revision. They never change your assessed skill levels, and recruiters don't see them."

function useTests() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["practice-tests", session?.user.id],
    enabled: !!session,
    refetchInterval: (q) => (q.state.data?.some((t) => t.status.active) ? 5000 : false),
    queryFn: async () => {
      const [tests, tasks, attempts] = await Promise.all([
        supabase.from("practice_tests").select("*").order("created_at", { ascending: false }),
        supabase
          .from("ai_tasks")
          .select("subject_id, status, stage, progress, error")
          .eq("subject_type", "practice_test")
          .eq("type", "item_generation"),
        supabase
          .from("assessment_attempts")
          .select("id, status, score, max_score, submitted_at, practice_test_id, created_at")
          .not("practice_test_id", "is", null)
          .order("created_at", { ascending: false }),
      ])
      for (const r of [tests, tasks, attempts]) if (r.error) throw new Error(explain(r.error))
      const byTest = new Map(tasks.data!.map((t) => [t.subject_id, t as GenerationTask]))
      return tests.data!.map((t) => {
        const mine = attempts.data!.filter((a) => a.practice_test_id === t.id)
        return {
          ...t,
          status: testStatus(byTest.get(t.id) ?? null, t.generated_count, t.question_count),
          open: mine.find((a) => a.status === "in_progress" || a.status === "paused") ?? null,
          submitted: mine.filter((a) => a.status === "submitted"),
          taken: mine.length > 0,
        }
      })
    },
  })
}
type Test = NonNullable<ReturnType<typeof useTests>["data"]>[number]

function useReadyMaterials() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["practice-materials", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("study_materials")
        .select("id, title, subject, skill_id, material_extractions(chars, topics)")
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return data
        .map((m) => {
          const x = m.material_extractions as { chars: number; topics: { name: string }[] } | null
          return { ...m, chars: x?.chars ?? 0, topics: (x?.topics ?? []).map((t) => t.name) }
        })
        .filter((m) => m.chars > 0)
    },
  })
}

export function PracticeTests() {
  const tests = useTests()
  const [building, setBuilding] = useState(false)

  return (
    <>
      <PageHead
        title="Practice tests"
        intro={`Build a timed test from your own study materials. Every question is written from a passage in your files, and after you submit you can see the page and the text it came from. ${PRACTICE_NOTE}`}
        actions={
          <Button onClick={() => setBuilding(true)}>
            <Plus aria-hidden /> Build a test
          </Button>
        }
      />
      <section className="panel">
        {tests.isLoading ? (
          <Loading rows={3} />
        ) : tests.error ? (
          <LoadError error={tests.error} retry={() => tests.refetch()} />
        ) : tests.data!.length === 0 ? (
          <Empty
            title="No practice tests yet"
            action={
              <Button variant="outline" onClick={() => setBuilding(true)}>
                <Plus aria-hidden /> Build your first test
              </Button>
            }
          >
            Choose study materials that have finished reading, the skills to practise and how many questions you want.
          </Empty>
        ) : (
          <div className="list">
            {tests.data!.map((t) => (
              <TestRow key={t.id} test={t} />
            ))}
          </div>
        )}
      </section>
      <BuildTest open={building} onClose={() => setBuilding(false)} />
    </>
  )
}

function TestRow({ test: t }: { test: Test }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [reviewing, setReviewing] = useState(false)
  const refresh = () => qc.invalidateQueries({ queryKey: ["practice-tests"] })
  const start = useMutation({
    mutationFn: async () => {
      if (t.open) return t.open.id
      const { data, error } = await supabase.rpc("start_practice_test", { p_test: t.id })
      if (error) throw new Error(explain(error))
      return data
    },
    onSuccess: (id) => navigate("/student/assessments/" + id),
  })
  const retry = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("retry_practice_test", { p_test: t.id })
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("delete_practice_test", { p_test: t.id })
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const latest = t.submitted[0]
  const notes = Array.isArray(t.notes) ? (t.notes as string[]) : []
  const meta = [
    t.subject,
    `${t.status.key === "ready" ? t.generated_count : t.question_count} questions`,
    `${t.duration_minutes} min`,
    difficultyOptions.find(([k]) => k === t.difficulty)?.[1].toLowerCase(),
    `built ${date(t.created_at)}`,
  ]

  return (
    <div className="material">
      <div className="list-item">
        <div className="row" style={gap(12)}>
          <ClipboardList size={20} aria-hidden className="muted" />
          <div>
            <strong>{t.title}</strong>
            <p className="muted small">{meta.filter(Boolean).join(", ")}</p>
            {t.status.detail && <p className="small">{t.status.detail}</p>}
            {latest && (
              <p className="small">
                Last score: {scoreLabel(latest.score, latest.max_score)}
                {t.submitted.length > 1 && `, ${t.submitted.length} attempts`}
              </p>
            )}
          </div>
        </div>
        <div className="row" style={gap(8)}>
          <State tone={t.status.tone}>{t.status.label}</State>
          {t.status.key === "ready" && (
            <Button size="sm" disabled={start.isPending} onClick={() => start.mutate()}>
              <Play aria-hidden /> {t.open ? "Continue" : latest ? "Take again" : "Start"}
            </Button>
          )}
          {t.status.canRetry && (
            <Button variant="outline" size="sm" disabled={retry.isPending} onClick={() => retry.mutate()}>
              <RotateCcw aria-hidden /> Retry
            </Button>
          )}
          {latest && (
            <Button variant="ghost" size="sm" aria-expanded={reviewing} onClick={() => setReviewing(!reviewing)}>
              {reviewing ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} {reviewing ? "Hide" : "Review"}
            </Button>
          )}
          {!t.taken && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${t.title}`}
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(`Delete "${t.title}" and its questions? This can't be undone.`)) remove.mutate()
              }}
            >
              <Trash2 aria-hidden />
            </Button>
          )}
        </div>
      </div>
      {(start.error || retry.error || remove.error) && (
        <Notice tone="error">{start.error?.message ?? retry.error?.message ?? remove.error?.message}</Notice>
      )}
      {t.status.key === "ready" && notes.length > 0 && (
        <ul className="small muted material-details">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {reviewing && latest && <Review testId={t.id} attemptId={latest.id} />}
    </div>
  )
}

type ReviewItem = {
  n: number
  question_id: string
  prompt: string
  options: { id: string; text: string }[]
  response: { choice?: string[] } | null
  correct: boolean | null
  score: number | null
  max_score: number | null
  answer: { correct?: string[] } | null
  explanation: string | null
}
type SourceItem = {
  question_id: string
  material_title: string
  page: number | null
  line_start: number | null
  quote: string
  kind: "new" | "exam_based"
  exam_question_number: string | null
  uncertain: boolean
  needs_review: boolean
}

function Review({ testId, attemptId }: { testId: string; attemptId: string }) {
  const review = useQuery({
    queryKey: ["practice-review", attemptId],
    queryFn: async () => {
      const [answers, sources] = await Promise.all([
        supabase.rpc("attempt_review", { p_attempt: attemptId }),
        supabase.rpc("practice_test_review", { p_test: testId }),
      ])
      if (answers.error) throw new Error(explain(answers.error))
      if (sources.error) throw new Error(explain(sources.error))
      const bySource = new Map((sources.data as SourceItem[]).map((s) => [s.question_id, s]))
      return (answers.data as ReviewItem[]).map((a) => ({ ...a, source: bySource.get(a.question_id) ?? null }))
    },
  })
  if (review.isLoading) return <Loading rows={2} />
  if (review.error) return <LoadError error={review.error} retry={() => review.refetch()} />
  const text = (options: ReviewItem["options"], ids: string[] | undefined) =>
    ids?.length ? ids.map((id) => options.find((o) => o.id === id)?.text ?? id).join(", ") : null

  return (
    <ol className="material-details review-list">
      {review.data!.map((q) => {
        const mine = text(q.options, q.response?.choice)
        const right = text(q.options, q.answer?.correct)
        const s = q.source
        return (
          <li key={q.question_id}>
            <p className="question-text">{q.prompt}</p>
            <p className="small">
              Your answer: {mine ?? "Not answered"}{" "}
              <State tone={q.correct ? "teal" : "plain"}>{q.correct ? "Correct" : mine ? "Incorrect" : "Unanswered"}</State>
            </p>
            {right ? (
              <p className="small">Correct answer: {right}</p>
            ) : (
              <p className="small muted">You chose not to see answers for this test.</p>
            )}
            {q.explanation && <p className="small muted">{q.explanation}</p>}
            {s && (
              <blockquote className="source-quote small">
                <span className="muted">
                  From {s.material_title}
                  {s.page ? `, page ${s.page}` : s.line_start ? `, line ${s.line_start}` : ""}
                  {s.kind === "exam_based" && s.exam_question_number && `, based on exam question ${s.exam_question_number}`}
                </span>
                <span>“{s.quote}”</span>
              </blockquote>
            )}
            {s && (s.uncertain || s.needs_review) && (
              <p className="small">
                {s.uncertain && <State tone="line">The AI model wasn't sure of this answer: check it against your notes</State>}{" "}
                {s.needs_review && <State tone="line">Needs review</State>}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

function BuildTest({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const materials = useReadyMaterials()
  const library = useSkillLibrary()
  const [title, setTitle] = useState("")
  const [subject, setSubject] = useState("")
  const [materialIds, setMaterialIds] = useState<string[]>([])
  const [topics, setTopics] = useState<string[]>([])
  const [skillIds, setSkillIds] = useState<string[]>([])
  const [questionTypes, setQuestionTypes] = useState<string[]>(["mcq_single"])
  const [difficulty, setDifficulty] = useState("mixed")
  const [count, setCount] = useState("10")
  const [minutes, setMinutes] = useState("15")
  const [marks, setMarks] = useState("1")
  const [language, setLanguage] = useState("en")
  const [showAnswers, setShowAnswers] = useState(true)
  const [useExams, setUseExams] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setTitle("")
      setSubject("")
      setMaterialIds([])
      setTopics([])
      setSkillIds([])
      setQuestionTypes(["mcq_single"])
      setDifficulty("mixed")
      setCount("10")
      setMinutes("15")
      setMarks("1")
      setLanguage("en")
      setShowAnswers(true)
      setUseExams(true)
      setError(null)
    }
  }, [open])

  const chosen = (materials.data ?? []).filter((m) => materialIds.includes(m.id))
  const topicChoices = useMemo(() => [...new Set(chosen.flatMap((m) => m.topics))].slice(0, 40), [chosen])

  function pickMaterial(id: string) {
    const next = toggle(materialIds, id)
    setMaterialIds(next)
    const m = materials.data?.find((x) => x.id === id)
    // A material linked to a skill suggests that skill; the student can untick it.
    if (m?.skill_id && next.includes(id) && !skillIds.includes(m.skill_id)) setSkillIds([...skillIds, m.skill_id])
    if (m && !subject && next.includes(id) && m.subject) setSubject(m.subject)
  }

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("practice_tests").insert({
        student_id: session!.user.id,
        title: title.trim(),
        subject: subject.trim() || null,
        material_ids: materialIds,
        topics: topics.filter((t) => topicChoices.includes(t)),
        skill_ids: skillIds,
        question_types: questionTypes,
        difficulty,
        question_count: Number(count),
        duration_minutes: Number(minutes),
        marks_per_question: Number(marks),
        language,
        show_answers: showAnswers,
        use_exam_questions: useExams,
      })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["practice-tests"] })
      onClose()
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const problem = checkTestForm({ title, materialIds, skillIds, questionTypes, count, minutes, marks })
    if (problem) return setError(problem)
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Build a practice test</DialogTitle>
          <DialogDescription>
            Questions are written by the local AI model from your chosen materials only. {PRACTICE_NOTE}
          </DialogDescription>
        </DialogHeader>
        <form className="form" onSubmit={submit} noValidate>
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} hint="For example, DBMS unit 3 revision." />
          <fieldset className="choice-group">
            <legend className="field-label">Study materials</legend>
            <div className="spread" style={{ alignItems: "center", marginBottom: 8 }}>
              <span className="small muted">Upload notes or previous papers first. Only files already read appear here.</span>
              <Button asChild size="sm" variant="outline">
                <Link to="/student/materials" onClick={onClose}>Upload study material</Link>
              </Button>
            </div>
            {materials.isLoading ? (
              <Loading rows={2} />
            ) : materials.error ? (
              <LoadError error={materials.error} retry={() => materials.refetch()} />
            ) : materials.data!.length === 0 ? (
              <p className="small muted">
                None ready yet. Upload a file in Study materials and wait until it has been read.
              </p>
            ) : (
              materials.data!.map((m) => (
                <label key={m.id} className="check">
                  <input type="checkbox" checked={materialIds.includes(m.id)} onChange={() => pickMaterial(m.id)} />
                  <span>
                    {m.title}
                    {m.subject && <span className="muted">, {m.subject}</span>}
                  </span>
                </label>
              ))
            )}
          </fieldset>
          {topicChoices.length > 0 && (
            <fieldset className="choice-group">
              <legend className="field-label">Topics (optional)</legend>
              <p className="small muted">Found in the materials you chose. Leave all unticked to use every topic.</p>
              {topicChoices.map((t) => (
                <label key={t} className="check">
                  <input type="checkbox" checked={topics.includes(t)} onChange={() => setTopics(toggle(topics, t))} />
                  {t}
                </label>
              ))}
            </fieldset>
          )}
          <fieldset className="choice-group">
            <legend className="field-label">Skills the questions are for</legend>
            <div className="check-grid">
              {(library.data?.skills ?? []).map((s) => (
                <label key={s.id} className="check">
                  <input type="checkbox" checked={skillIds.includes(s.id)} onChange={() => setSkillIds(toggle(skillIds, s.id))} />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="choice-group">
            <legend className="field-label">Question types</legend>
            {questionTypeOptions.map(([v, label]) => (
              <label key={v} className="check">
                <input type="checkbox" checked={questionTypes.includes(v)} onChange={() => setQuestionTypes(toggle(questionTypes, v))} />
                {label}
              </label>
            ))}
            <p className="small muted">Written answers come later, with marking an admin reviews.</p>
          </fieldset>
          <div className="row" style={gap(12)}>
            <TextField label="Questions" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 2))} />
            <TextField label="Time limit (minutes)" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))} />
            <TextField label="Marks each" inputMode="decimal" value={marks} onChange={(e) => setMarks(e.target.value.replace(/[^\d.]/g, "").slice(0, 4))} />
          </div>
          <div className="row" style={gap(12)}>
            <SelectField label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} options={difficultyOptions} />
            <SelectField label="Language" value={language} onChange={(e) => setLanguage(e.target.value)} options={languageOptions} />
          </div>
          <TextField label="Subject" optional value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} />
          <label className="check">
            <input type="checkbox" checked={useExams} onChange={(e) => setUseExams(e.target.checked)} />
            <span>Use questions from my previous exam papers as a guide</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} />
            <span>Show correct answers after I submit</span>
          </label>
          {(error || save.error) && <Notice tone="error">{error ?? save.error?.message}</Notice>}
          <div className="row">
            <Submit pending={save.isPending}>Build test</Submit>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
