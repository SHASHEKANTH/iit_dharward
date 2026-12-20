import { useEffect, useMemo, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronDown, ChevronRight, FileText, RotateCcw, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextField } from "@/ui"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { bytes, date } from "@/lib/format"
import { checkFile, extensionOf, openPrivateFile, storageKey, upload } from "@/lib/files"
import { useSkillLibrary } from "@/lib/skills"
import {
  locationLabel,
  materialFileRule,
  materialKindLabel,
  materialKinds,
  materialStatus,
  type MaterialExtraction,
  type MaterialTask,
} from "@/lib/materials"

type Topic = { name: string; kind: "heading" | "skill"; mentions?: number; pages: number[] }

function useMaterials() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["study-materials", session?.user.id],
    enabled: !!session,
    refetchInterval: (q) =>
      q.state.data?.some((m) => materialStatus(m.task, m.material_extractions).active) ? 5000 : false,
    queryFn: async () => {
      const [materials, tasks] = await Promise.all([
        supabase
          .from("study_materials")
          .select("*, skills(name), material_extractions(pages_total, pages_read, pages_needing_ocr, needs_review, ocr_available, topics, skipped, languages)")
          .order("created_at", { ascending: false }),
        supabase
          .from("ai_tasks")
          .select("subject_id, status, stage, progress, error")
          .eq("subject_type", "material")
          .eq("type", "material_extract"),
      ])
      if (materials.error) throw new Error(explain(materials.error))
      if (tasks.error) throw new Error(explain(tasks.error))
      const byMaterial = new Map(tasks.data.map((t) => [t.subject_id, t as MaterialTask]))
      return materials.data.map((m) => ({ ...m, task: byMaterial.get(m.id) ?? null }))
    },
  })
}
type Material = NonNullable<ReturnType<typeof useMaterials>["data"]>[number]

export function StudyMaterials() {
  const materials = useMaterials()
  const [adding, setAdding] = useState(false)
  const [subject, setSubject] = useState("")
  const [kind, setKind] = useState("")
  const subjects = useMemo(
    () => [...new Set((materials.data ?? []).map((m) => m.subject).filter((s): s is string => !!s))].sort(),
    [materials.data],
  )
  const shown = (materials.data ?? []).filter((m) => (!subject || m.subject === subject) && (!kind || m.kind === kind))

  return (
    <>
      <PageHead
        title="Study materials"
        intro="Upload your notes, slides and previous exam papers. Only you can see them. HI Skill reads each file page by page, finds its topics, and lists the questions in previous papers with their page numbers."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Upload aria-hidden /> Upload material
          </Button>
        }
      />
      <section className="panel">
        {materials.isLoading ? (
          <Loading rows={3} />
        ) : materials.error ? (
          <LoadError error={materials.error} retry={() => materials.refetch()} />
        ) : materials.data!.length === 0 ? (
          <Empty
            title="No study materials yet"
            action={
              <Button variant="outline" onClick={() => setAdding(true)}>
                <Upload aria-hidden /> Upload your first file
              </Button>
            }
          >
            {materialFileRule.describe}. Previous exam papers are the most useful: their questions are listed page by page.
          </Empty>
        ) : (
          <>
            <div className="row filters" style={gap(12)}>
              <SelectField
                label="Subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                options={[["", "All subjects"], ...subjects.map((s) => [s, s] as [string, string])]}
              />
              <SelectField
                label="Type"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                options={[["", "All types"], ...materialKinds]}
              />
            </div>
            {shown.length === 0 ? (
              <Empty title="Nothing matches these filters" />
            ) : (
              <div className="list">
                {shown.map((m) => (
                  <MaterialRow key={m.id} material={m} />
                ))}
              </div>
            )}
          </>
        )}
      </section>
      <AddMaterial open={adding} onClose={() => setAdding(false)} subjects={subjects} />
    </>
  )
}

function MaterialRow({ material: m }: { material: Material }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const status = materialStatus(m.task, m.material_extractions as MaterialExtraction | null)
  const refresh = () => qc.invalidateQueries({ queryKey: ["study-materials"] })
  const retry = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("retry_material_processing", { p_material: m.id })
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: async () => {
      const s = await supabase.storage.from(materialFileRule.bucket).remove([m.storage_key])
      if (s.error) throw new Error(s.error.message)
      const { error } = await supabase.from("study_materials").delete().eq("id", m.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const done = status.key === "completed" || status.key === "needs_ocr"
  const meta = [
    materialKindLabel(m.kind),
    m.subject,
    m.course,
    m.semester && `semester ${m.semester}`,
    m.exam_year && `${m.exam_year}`,
    m.topic,
    m.skills?.name && `for ${m.skills.name}`,
    bytes(m.bytes),
    `added ${date(m.created_at)}`,
  ]

  return (
    <div className="material">
      <div className="list-item">
        <div className="row" style={gap(12)}>
          <FileText size={20} aria-hidden className="muted" />
          <div>
            <button
              type="button"
              className="text-link"
              onClick={() =>
                openPrivateFile(materialFileRule.bucket, m.storage_key, m.file_name).catch((e: Error) => setOpenError(e.message))
              }
            >
              {m.title}
            </button>
            <p className="muted small">{meta.filter(Boolean).join(", ")}</p>
            {status.detail && <p className="small">{status.detail}</p>}
          </div>
        </div>
        <div className="row" style={gap(8)}>
          <State tone={status.tone}>{status.label}</State>
          {status.canRetry && (
            <Button variant="outline" size="sm" disabled={retry.isPending} onClick={() => retry.mutate()}>
              <RotateCcw aria-hidden /> Retry
            </Button>
          )}
          {done && (
            <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} {open ? "Hide" : "What was read"}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete ${m.title}`}
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Delete "${m.title}" and everything read from it? This can't be undone.`)) remove.mutate()
            }}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
      {(openError || retry.error || remove.error) && (
        <Notice tone="error">{openError ?? retry.error?.message ?? remove.error?.message}</Notice>
      )}
      {open && done && <MaterialDetails material={m} />}
    </div>
  )
}

function MaterialDetails({ material: m }: { material: Material }) {
  const x = m.material_extractions
  const slides = extensionOf(m.file_name) === "pptx"
  const questions = useQuery({
    queryKey: ["material-questions", m.id],
    enabled: m.kind === "previous_paper",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("material_questions")
        .select("id, number, page, text, marks, needs_review")
        .eq("material_id", m.id)
        .order("position")
      if (error) throw new Error(explain(error))
      return data
    },
  })
  if (!x) return null
  const topics = (Array.isArray(x.topics) ? x.topics : []) as Topic[]
  const skipped = (Array.isArray(x.skipped) ? x.skipped : []) as string[]
  const unit = slides ? "slides" : "pages"

  return (
    <div className="material-details">
      <p className="small">
        {x.pages_total > 0
          ? `${x.pages_read} of ${x.pages_total} ${unit} read.`
          : "This file has no fixed pages, so locations are given as line numbers."}
      </p>
      {x.needs_review && (
        <Notice tone="info" title="Needs review">
          Kannada or Hindi text was found. Topics and questions are found by patterns and may be incomplete for these
          languages, so check them against the file.
        </Notice>
      )}
      {skipped.length > 0 && (
        <ul className="small muted">
          {skipped.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}

      <h3>Topics</h3>
      {topics.length === 0 ? (
        <p className="muted small">
          No unit or chapter headings, and no skills from the HI Skill library, were found in the text.
        </p>
      ) : (
        <ul className="chips">
          {topics.map((t) => (
            <li key={t.kind + t.name}>
              <State tone={t.kind === "skill" ? "teal" : "line"}>
                {t.name}
                {t.pages.length > 0 && ` · ${slides ? "slide" : "p."} ${t.pages.slice(0, 6).join(", ")}${t.pages.length > 6 ? "…" : ""}`}
              </State>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">
        Headings come from lines such as "Unit 2: Normalisation". Skills are names from the HI Skill library found in the text.
      </p>

      {m.kind === "previous_paper" && (
        <>
          <h3>Questions in this paper</h3>
          {questions.isLoading ? (
            <Loading rows={2} />
          ) : questions.error ? (
            <LoadError error={questions.error} retry={() => questions.refetch()} />
          ) : questions.data!.length === 0 ? (
            <p className="muted small">
              No numbered questions were found. Questions are recognised when they start with a number such as "Q1." or "1)".
            </p>
          ) : (
            <table className="table compact">
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">Question</th>
                  <th scope="col">Marks</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {questions.data!.map((q) => (
                  <tr key={q.id}>
                    <td>{q.number}</td>
                    <td className="question-text">
                      {q.text}
                      {q.needs_review && (
                        <>
                          {" "}
                          <State tone="plain">Needs review</State>
                        </>
                      )}
                    </td>
                    <td>{q.marks ?? "–"}</td>
                    <td>{locationLabel(q, slides)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted small">
            Found by their numbering, without AI, so nothing here is invented. A question may be split or merged if the
            paper's layout is unusual.
          </p>
        </>
      )}
    </div>
  )
}

function AddMaterial({ open, onClose, subjects }: { open: boolean; onClose: () => void; subjects: string[] }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const library = useSkillLibrary()
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState("")
  const [kind, setKind] = useState("notes")
  const [subject, setSubject] = useState("")
  const [course, setCourse] = useState("")
  const [semester, setSemester] = useState("")
  const [topic, setTopic] = useState("")
  const [year, setYear] = useState("")
  const [skill, setSkill] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setFile(null)
      setTitle("")
      setKind("notes")
      setSubject("")
      setCourse("")
      setSemester("")
      setTopic("")
      setYear("")
      setSkill("")
      setError(null)
    }
  }, [open])

  const save = useMutation({
    mutationFn: async () => {
      const uid = session!.user.id
      const key = storageKey(uid, "materials", file!.name)
      await upload(materialFileRule.bucket, key, file!)
      const { error } = await supabase.from("study_materials").insert({
        student_id: uid,
        title: title.trim(),
        kind,
        subject: subject.trim() || null,
        course: course.trim() || null,
        semester: semester ? Number(semester) : null,
        topic: topic.trim() || null,
        exam_year: kind === "previous_paper" && year ? Number(year) : null,
        skill_id: skill || null,
        file_name: file!.name,
        storage_key: key,
        bytes: file!.size,
      })
      if (error) {
        await supabase.storage.from(materialFileRule.bucket).remove([key])
        throw new Error(explain(error))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["study-materials"] })
      onClose()
    },
  })

  function choose(f: File | null) {
    setFile(f)
    if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 200))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!file) return setError("Choose a file.")
    const problem = checkFile(file, materialFileRule)
    if (problem) return setError(problem)
    if (!title.trim()) return setError("Give the material a title.")
    const y = Number(year)
    if (kind === "previous_paper" && year && (!Number.isInteger(y) || y < 1990 || y > new Date().getFullYear() + 1))
      return setError("Enter the exam year as four digits, for example 2024.")
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload study material</DialogTitle>
          <DialogDescription>{materialFileRule.describe}. Only you can open it.</DialogDescription>
        </DialogHeader>
        <form className="form" onSubmit={submit} noValidate>
          <label className="dropzone">
            <Upload aria-hidden />
            <strong>{file ? file.name : "Choose a file"}</strong>
            <span className="muted small">{file ? bytes(file.size) : materialFileRule.describe}</span>
            <input
              type="file"
              className="sr-only"
              accept={materialFileRule.extensions.map((e) => "." + e).join(",")}
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
          </label>
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
          <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value)} options={materialKinds} />
          <TextField
            label="Subject"
            optional
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={120}
            list="material-subjects"
            hint="For example, Database Management Systems."
          />
          <datalist id="material-subjects">
            {subjects.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <div className="row" style={gap(12)}>
            <TextField label="Degree or course" optional value={course} onChange={(e) => setCourse(e.target.value)} maxLength={120} />
            <SelectField
              label="Semester"
              optional
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              options={[["", "Not set"], ...Array.from({ length: 12 }, (_, i) => [`${i + 1}`, `${i + 1}`] as [string, string])]}
            />
          </div>
          {kind === "previous_paper" && (
            <TextField
              label="Exam year"
              optional
              inputMode="numeric"
              value={year}
              onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
          )}
          <TextField label="Topic" optional value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} />
          <SelectField
            label="Skill it relates to"
            optional
            value={skill}
            onChange={(e) => setSkill(e.target.value)}
            options={[["", "None"], ...(library.data?.skills ?? []).map((s) => [s.id, s.name] as [string, string])]}
          />
          {(error || save.error) && <Notice tone="error">{error ?? save.error?.message}</Notice>}
          <div className="row">
            <Submit pending={save.isPending}>Upload</Submit>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
