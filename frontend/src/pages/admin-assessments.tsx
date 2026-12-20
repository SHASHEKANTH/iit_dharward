import { useState } from "react"
import { useQuery, useMutation } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useSkillLibrary } from "@/lib/skills"
import { useAuth } from "@/lib/auth"
import { supabase, explain } from "@/lib/supabase"
import { PageHead, SelectField, TextField, gap, Loading, LoadError, Notice } from "@/ui"

type Question = {
  prompt: string
  topic: string
  options: { id: string; text: string }[]
  source_ref: {
    location: string
    quote: string
    domain: string
    checksum: string
    model: { model: string; digest: string }
  }
  question_keys: { answer: { correct: string[] }; explanation: string }
}
type Dashboard = {
  students: { id: string; display_name: string | null; status: string }[]
  more: boolean
  materials: { id: string; filename: string; kind: string; checksum: string }[]
  drafts: { id: string; title: string; assessment_items: { questions: Question }[] }[]
}

export function AdminAssessments() {
  const { session } = useAuth()
  const [offset, page] = useState(0)
  const [material, choose] = useState("")
  const [start, selectStart] = useState(0)
  const skills = useSkillLibrary()
  const query = useQuery({
    queryKey: ["assessment-admin", session?.user.id, offset],
    queryFn: () => api<Dashboard>("/assessments/admin?offset=" + offset),
  })
  const source = useQuery({
    queryKey: ["assessment-material", session?.user.id, material],
    enabled: !!material,
    queryFn: () => api<{ location: string; text: string }[]>("/assessments/materials/" + material),
  })
  function change(id: string) {
    choose(id)
    selectStart(0)
  }
  const upload = useMutation({
    mutationFn: (form: FormData) => {
      const file = form.get("file") as File
      return api<{ id: string }>(
        "/assessments/materials?" +
          new URLSearchParams({ filename: file.name, kind: String(form.get("kind")) }),
        { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file },
      )
    },
    onSuccess: async (row) => {
      await query.refetch()
      change(row.id)
    },
  })
  const generate = useMutation({
    mutationFn: (form: FormData) =>
      api("/assessments/generate", {
        method: "POST",
        body: JSON.stringify({
          material_id: material,
          start,
          skill_id: form.get("skill"),
          title: form.get("title"),
          domain: form.get("domain"),
          count: Number(form.get("count")),
          minutes: Number(form.get("minutes")),
        }),
      }),
    onSuccess: async () => {
      await query.refetch()
    },
  })
  const publish = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("publish_generated_exam", { p_exam: id })
      if (error) throw new Error(explain(error))
    },
    onSuccess: async () => {
      await query.refetch()
    },
  })
  if (query.error) return <LoadError error={query.error} retry={() => query.refetch()} />
  if (!query.data) return <Loading />
  const { materials, drafts, students, more } = query.data
  return (
    <>
      <PageHead
        title="Assessments"
        intro="Upload approved learning materials, generate questions and review every answer before publishing."
      />
      <div className="stack" style={gap(20)}>
        <form
          className="panel stack"
          style={gap(12)}
          onSubmit={(e) => {
            e.preventDefault()
            upload.mutate(new FormData(e.currentTarget))
          }}
        >
          <h2>Source library</h2>
          <SelectField
            label="Material type"
            name="kind"
            options={[
              ["notes", "Notes"],
              ["paper", "Previous paper"],
            ]}
          />
          <label>
            PDF, TXT or Markdown up to 5 MiB <input type="file" name="file" accept=".pdf,.txt,.md" required />
          </label>
          <p>
            Only extracted text and the file checksum are retained. Remove personal information before
            uploading.
          </p>
          {upload.error && <Notice tone="error">{upload.error.message}</Notice>}
          <Button disabled={upload.isPending} type="submit">
            Upload material
          </Button>
        </form>
        {!!materials.length && (
          <form
            className="panel stack"
            style={gap(12)}
            onSubmit={(e) => {
              e.preventDefault()
              generate.mutate(new FormData(e.currentTarget))
            }}
          >
            <h2>Generate a draft</h2>
            <SelectField
              label="Recent materials"
              required
              value={material}
              onChange={(e) => change(e.target.value)}
              options={[
                ["", "Select material"],
                ...materials.map((m): [string, string] => [
                  m.id,
                  m.filename + " · " + m.kind + " · " + m.checksum.slice(0, 10),
                ]),
              ]}
            />
            {source.error && <LoadError error={source.error} retry={() => source.refetch()} />}
            {source.data && (
              <>
                <SelectField
                  label="Starting passage"
                  value={start}
                  onChange={(e) => selectStart(Number(e.target.value))}
                  options={source.data.map((p, i) => [String(i), p.location])}
                />
                <p className="small muted">{source.data[start]?.text}</p>
              </>
            )}
            <TextField label="Exam title" name="title" required minLength={3} maxLength={120} />
            {skills.error && <LoadError error={skills.error} retry={() => skills.refetch()} />}
            <SelectField
              label="Skill"
              name="skill"
              required
              options={skills.data?.skills.map((s) => [s.id, s.name]) ?? []}
            />
            <SelectField
              label="Domain"
              name="domain"
              options={["Technical", "Reasoning", "Aptitude"].map((d) => [d, d])}
            />
            <TextField label="Minutes" type="number" name="minutes" min={5} max={300} required />
            <TextField label="Questions" type="number" name="count" min={4} max={12} required />
            {generate.error && <Notice tone="error">{generate.error.message}</Notice>}
            <Button type="submit" disabled={!source.data || !skills.data || generate.isPending}>
              {generate.isPending ? "Generating…" : "Generate questions"}
            </Button>
          </form>
        )}
        <section className="panel stack" style={gap(14)}>
          <h2>Drafts awaiting review</h2>
          {publish.error && <Notice tone="error">{publish.error.message}</Notice>}
          {!drafts.length && <p>No drafts awaiting review.</p>}
          {drafts.map((d) => (
            <details key={d.id}>
              <summary>{d.title}</summary>
              {d.assessment_items.map(({ questions: q }, i) => (
                <div
                  key={i}
                  className="stack"
                  style={{ ...gap(6), overflowWrap: "anywhere", marginBlock: 18 }}
                >
                  <strong>
                    {q.source_ref.domain} · {q.topic} · {q.prompt}
                  </strong>
                  {q.options.map((o) => (
                    <p key={o.id}>
                      {o.id}. {o.text}
                    </p>
                  ))}
                  <p>
                    Answer {q.question_keys.answer.correct.join(", ")} · {q.question_keys.explanation}
                  </p>
                  <blockquote>{q.source_ref.quote}</blockquote>
                  <p className="small muted">
                    {q.source_ref.location} · File SHA-256 {q.source_ref.checksum} ·{" "}
                    {q.source_ref.model.model} · {q.source_ref.model.digest}
                  </p>
                </div>
              ))}
              <Button
                disabled={publish.isPending}
                onClick={() => {
                  if (
                    window.confirm("Have you verified every question, source and key? Publish to students?")
                  )
                    publish.mutate(d.id)
                }}
              >
                Approve and publish
              </Button>
            </details>
          ))}
        </section>
        <section className="panel stack" style={gap(12)}>
          <h2>Registered students</h2>
          {!students.length && <p>No registered students on this page.</p>}
          {students.map((s) => (
            <div className="spread" key={s.id}>
              <span>{s.display_name || s.id}</span>
              <span>{s.status}</span>
            </div>
          ))}
          <div className="spread">
            <Button disabled={!offset} onClick={() => page(offset - 50)}>
              Previous
            </Button>
            <Button disabled={!more} onClick={() => page(offset + 50)}>
              Next
            </Button>
          </div>
        </section>
      </div>
    </>
  )
}
