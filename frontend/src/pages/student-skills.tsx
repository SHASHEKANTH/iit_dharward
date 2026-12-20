import { AssessmentSummary } from "@/pages/assessments"
import { useMemo, useState, type FormEvent } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { date, dateTime, levelHint, levelLabel } from "@/lib/format"
import { SkillFindings } from "@/components/analysis"
import { stageById, stages, useEvidence, useSkillLibrary, type ClaimedSkill, type Evidence, type Stage } from "@/lib/skills"
import { levelText, statusText, statusTone, usePortfolio } from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, SkillLabels, State, Submit, TextArea, TextField } from "@/ui"

export function StudentSkills() {
  const evidence = useEvidence()
  const portfolio = usePortfolio()
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("")
  const [stage, setStage] = useState<"" | Stage>("")

  const skills = evidence.data?.skills ?? []
  const categories = [...new Set(skills.map((s) => s.category))].sort()
  const shown = skills.filter(
    (s) =>
      (!query || s.name.toLowerCase().includes(query.toLowerCase())) &&
      (!category || s.category === category) &&
      (!stage || s.stage === stage),
  )

  return (
    <>
      <PageHead
        title="Claimed skills"
        intro="Every skill you add here is SELF-DECLARED. It becomes verified only through assessments, practical tasks and reviewed projects."
        actions={
          <Button asChild variant="outline">
            <Link to="/student/verified">Verified skills</Link>
          </Button>
        }
      />
      {portfolio.data && portfolio.data.verified.some((v) => v.status !== "not_assessed") && (
        <section className="panel stack" style={{ ...gap(10), marginBottom: 20 }}>
          <div className="spread">
            <h2>Verified skills</h2>
            <Button asChild variant="outline" size="sm">
              <Link to="/student/verified">Open verification evidence</Link>
            </Button>
          </div>
          <div className="list">
            {portfolio.data.verified
              .filter((v) => v.status !== "not_assessed")
              .map((v) => (
                <div key={v.skill_id} className="list-item">
                  <div>
                    <strong>{v.name}</strong>
                    <p className="small muted">{v.explanation}</p>
                  </div>
                  <State tone={statusTone(v.status)}>
                    {statusText(v.status)}{v.level != null ? ` · ${levelText(v.level)}` : ""}
                  </State>
                </div>
              ))}
          </div>
        </section>
      )}
      {evidence.isLoading ? (
        <Loading rows={4} />
      ) : evidence.error ? (
        <LoadError error={evidence.error} retry={() => evidence.refetch()} />
      ) : skills.length === 0 ? (
        <section className="panel">
          <Empty
            title="You haven't added any skills"
            action={
              <Button onClick={() => setAdding(true)}>
                <Plus aria-hidden /> Add your first skill
              </Button>
            }
          >
            Pick from the skill library and say honestly how strong you are. Then link projects that show the skill.
          </Empty>
        </section>
      ) : (
        <div className="stack" style={gap(20)}>
          <StageStrip skills={skills} active={stage} onPick={(s) => setStage(s === stage ? "" : s)} />
          <section className="panel">
            <div className="filters">
              <label className="search">
                <Search size={16} aria-hidden />
                <span className="sr-only">Search your skills</span>
                <input className="input" placeholder="Search your skills" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <select className="select" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              {(query || category || stage) && (
                <Button variant="ghost" size="sm" onClick={() => (setQuery(""), setCategory(""), setStage(""))}>
                  Clear filters
                </Button>
              )}
            </div>
            {shown.length === 0 ? (
              <Empty title="No skills match these filters" />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Skill</th>
                    <th scope="col">Claimed level</th>
                    <th scope="col">Verification</th>
                    <th scope="col">Evidence</th>
                    <th scope="col">Added</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s) => (
                    <tr key={s.skill_id}>
                      <td>
                        <Link className="table-title" to={`/student/skills/${s.skill_id}`}>
                          {s.name}
                        </Link>
                        <span className="muted small">{s.category}</span>{" "}
                        <State tone="line">SELF-DECLARED</State>
                      </td>
                      <td data-label="Claimed level">
                        {s.claimed_level} · {levelLabel[s.claimed_level]}
                      </td>
                      <td data-label="Verification">
                        {(() => {
                          const decision = portfolio.data?.verified.find((v) => v.skill_id === s.skill_id)
                          if (!decision || decision.status === "not_assessed") return <State tone="plain">Not assessed</State>
                          return (
                            <State tone={statusTone(decision.status)}>
                              {statusText(decision.status)}{decision.level != null ? ` · ${levelText(decision.level)}` : ""}
                            </State>
                          )
                        })()}
                        <div className="small muted"><StageChip stage={s.stage} /></div>
                      </td>
                      <td data-label="Evidence">{evidenceText(s)}</td>
                      <td data-label="Added">{date(s.claimed_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
      <AddSkill open={adding} onClose={() => setAdding(false)} claimed={new Set(skills.map((s) => s.skill_id))} />
    </>
  )
}

function evidenceText(s: ClaimedSkill) {
  const parts = []
  if (s.submittedProjects.length) parts.push(`${s.submittedProjects.length} submitted project${s.submittedProjects.length > 1 ? "s" : ""}`)
  const drafts = s.projectIds.length - s.submittedProjects.length
  if (drafts > 0) parts.push(`${drafts} draft`)
  if (s.certificates.length) parts.push(`${s.certificates.length} certificate${s.certificates.length > 1 ? "s" : ""}`)
  return parts.join(", ") || "None yet"
}

export function StageChip({ stage }: { stage: Stage }) {
  const s = stageById[stage]
  return (
    <span className="stage-chip">
      <span className="key" style={{ background: s.color }} aria-hidden />
      {s.label}
    </span>
  )
}

function StageStrip({ skills, active, onPick }: { skills: ClaimedSkill[]; active: string; onPick: (s: Stage) => void }) {
  return (
    <div className="stage-strip" role="group" aria-label="Filter by where each skill stands">
      {stages.map((s) => {
        const n = skills.filter((k) => k.stage === s.id).length
        return (
          <button key={s.id} type="button" aria-pressed={active === s.id} onClick={() => onPick(s.id)} title={s.hint}>
            <span className="key" style={{ background: s.color }} aria-hidden />
            <strong>{n}</strong>
            <span>{s.label}</span>
          </button>
        )
      })}
    </div>
  )
}

function LevelChoice({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <fieldset className="level-choice">
      <legend className="field-label">How strong are you?</legend>
      <p className="field-hint">Be honest. A lower claim that your work supports reads better than a high one it doesn't.</p>
      {[1, 2, 3, 4].map((n) => (
        <label key={n} className="level-option" data-checked={value === n || undefined}>
          <input type="radio" name="level" checked={value === n} onChange={() => onChange(n)} />
          <span>
            <strong>
              {n} · {levelLabel[n]}
            </strong>
            <span className="muted small">{levelHint[n]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

function AddSkill({ open, onClose, claimed }: { open: boolean; onClose: () => void; claimed: Set<string> }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const library = useSkillLibrary()
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("")
  const [picked, setPicked] = useState<string | null>(null)
  const [level, setLevel] = useState(0)
  const [years, setYears] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (library.data?.skills ?? []).filter(
      (s) =>
        (!category || s.category === category) &&
        (!q ||
          s.name.toLowerCase().includes(q) ||
          (library.data?.aliases.get(s.id) ?? []).some((a) => a.toLowerCase().includes(q))),
    )
  }, [library.data, query, category])
  const skill = library.data?.skills.find((s) => s.id === picked)

  function reset() {
    setQuery("")
    setCategory("")
    setPicked(null)
    setLevel(0)
    setYears("")
    setNote("")
    setError(null)
  }

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("student_skills").insert({
        student_id: session!.user.id,
        skill_id: picked!,
        claimed_level: level,
        years_experience: years ? Number(years) : null,
        experience_note: note.trim() || null,
      })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["evidence"] })
      qc.invalidateQueries({ queryKey: ["student-summary"] })
      const id = picked
      reset()
      onClose()
      navigate(`/student/skills/${id}`)
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!picked) return setError("Choose a skill.")
    if (!level) return setError("Choose how strong you are.")
    const y = Number(years)
    if (years && (Number.isNaN(y) || y < 0 || y > 40)) return setError("Years of experience must be between 0 and 40.")
    setError(null)
    save.mutate()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          reset()
          onClose()
        }
      }}
    >
      <DialogContent className="dialog-wide">
        <DialogHeader>
          <DialogTitle>{skill ? `Add ${skill.name}` : "Add a skill"}</DialogTitle>
          <DialogDescription>
            {skill ? skill.category : "Search the skill library. Ask us through Contact if a skill you need is missing."}
          </DialogDescription>
        </DialogHeader>
        {library.error ? (
          <LoadError error={library.error} retry={() => library.refetch()} />
        ) : !skill ? (
          <div className="stack" style={gap(12)}>
            <div className="filters">
              <label className="search">
                <Search size={16} aria-hidden />
                <span className="sr-only">Search skills</span>
                <input className="input" autoFocus placeholder="Python, SQL, React…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <select className="select" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {(library.data?.categories ?? []).map((c) => (
                  <option key={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="skill-picker" role="listbox" aria-label="Skills">
              {library.isLoading ? (
                <Loading rows={3} />
              ) : matches.length === 0 ? (
                <p className="muted">No skill matches “{query}”.</p>
              ) : (
                matches.map((s) => {
                  const has = claimed.has(s.id)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      disabled={has}
                      onClick={() => setPicked(s.id)}
                    >
                      <strong>{s.name}</strong>
                      <span className="muted small">{has ? "Already on your profile" : s.category}</span>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        ) : (
          <form className="form" onSubmit={submit} noValidate>
            <LevelChoice value={level} onChange={setLevel} />
            <div className="form-grid">
              <TextField label="Years of experience" optional inputMode="decimal" value={years} onChange={(e) => setYears(e.target.value)} maxLength={4} />
            </div>
            <TextArea
              label="Where you've used it"
              optional
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              hint="A sentence or two: a course, a project, an internship."
            />
            {(error || save.error) && <Notice tone="error">{error ?? save.error?.message}</Notice>}
            <div className="row">
              <Submit pending={save.isPending}>Add skill</Submit>
              <Button type="button" variant="ghost" onClick={() => setPicked(null)}>
                Choose a different skill
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** A 0 to 4 track with the claimed and demonstrated levels marked on it. */
function LevelScale({ claimed, demonstrated }: { claimed: number; demonstrated: number | null }) {
  return (
    <div className="level-scale">
      <div className="level-track" aria-hidden>
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n} className="level-tick" style={{ left: `${n * 25}%` }}>
            <span>{n === 0 ? "Below level 1" : levelLabel[n]}</span>
          </span>
        ))}
        <span className="level-mark" data-kind="claimed" style={{ left: `${claimed * 25}%` }} />
        {demonstrated != null && <span className="level-mark" data-kind="demonstrated" style={{ left: `${demonstrated * 25}%` }} />}
      </div>
      <dl className="level-read">
        <div>
          <dt>
            <span className="key" data-shape="ring" aria-hidden /> Claimed
          </dt>
          <dd>
            {claimed} · {levelLabel[claimed]}
          </dd>
        </div>
        <div>
          <dt>
            <span className="key" style={{ background: "#12665f" }} aria-hidden /> Demonstrated
          </dt>
          <dd>{demonstrated != null ? `${demonstrated} · ${demonstrated === 0 ? "Below level 1" : levelLabel[demonstrated]}` : "Not yet demonstrated"}</dd>
        </div>
      </dl>
    </div>
  )
}

const eventText: Record<string, string> = {
  claimed: "Claimed",
  level_changed: "Changed claimed level",
  state_changed: "Status updated",
  removed: "Removed",
}

export function StudentSkillDetail() {
  const { skillId } = useParams()
  const evidence = useEvidence()
  const history = useQuery({
    queryKey: ["skill-history", skillId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_skill_events")
        .select("id, at, kind, claimed_level, evidence_level, state_labels")
        .eq("skill_id", skillId!)
        .order("at", { ascending: false })
        .limit(50)
      if (error) throw new Error(explain(error))
      return data
    },
  })

  const skill = evidence.data?.skills.find((s) => s.skill_id === skillId)
  if (evidence.isLoading) return <Loading rows={5} />
  if (evidence.error) return <LoadError error={evidence.error} retry={() => evidence.refetch()} />
  if (!skill)
    return (
      <>
        <PageHead title="Skill not found" back={{ to: "/student/skills", label: "Skills" }} />
        <Empty title="This skill isn't on your profile" action={<Link className="text-link" to="/student/skills">Back to your skills</Link>} />
      </>
    )

  return (
    <>
      <PageHead title={skill.name} intro={skill.category} back={{ to: "/student/skills", label: "Skills" }} actions={<StageChip stage={skill.stage} />} />
      <div className="grid-2">
        <div className="stack" style={gap(20)}>
          <section className="panel">
            <div className="panel-head">
              <h2>Claimed and demonstrated level</h2>
              <p>{skill.assessed_level != null ? "Based on graded answers." : "Based on project evidence when available."}</p>
            </div>
            <LevelScale claimed={skill.claimed_level} demonstrated={skill.assessed_level ?? skill.evidence_level} />
            <p className="small muted" style={{ marginTop: 14 }}>
              {stageById[skill.stage].hint} Stored labels: <SkillLabels labels={skill.state_labels} />
            </p>
          </section>
          <SkillEvidence skill={skill} data={evidence.data!} />
          <VerificationDetails skillId={skill.skill_id} />
          <section className="panel">
            <div className="panel-head">
              <h2>Assessments</h2>
            </div>
            <AssessmentSummary skillId={skill.skill_id} />
          </section>
          <SkillFindings skillId={skill.skill_id} />
        </div>
        <div className="stack" style={gap(20)}>
          <ClaimEditor key={skill.skill_id} skill={skill} />
          <section className="panel">
            <div className="panel-head">
              <h2>History</h2>
            </div>
            {history.isLoading ? (
              <Loading rows={2} />
            ) : history.error ? (
              <LoadError error={history.error} />
            ) : (
              <ol className="timeline">
                {history.data!.map((h) => (
                  <li key={h.id}>
                    <strong>{eventText[h.kind] ?? h.kind}</strong>
                    <p className="muted small">
                      {h.claimed_level != null && `${levelLabel[h.claimed_level]}, `}
                      {dateTime(h.at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

function SkillEvidence({ skill, data }: { skill: ClaimedSkill; data: Evidence }) {
  const projects = data.projects.filter((p) => skill.projectIds.includes(p.id))
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Evidence</h2>
        <Button asChild variant="outline" size="sm">
          <Link to="/student/projects/new">Add a project</Link>
        </Button>
        <p>Projects you've linked to {skill.name}, and certificates you've tagged with it.</p>
      </div>
      {projects.length === 0 && skill.certificates.length === 0 ? (
        <Empty title="No evidence linked">
          Open a draft project and tick {skill.name} under “Skills it shows”, or tag a certificate on your profile page.
        </Empty>
      ) : (
        <div className="list">
          {projects.map((p) => (
            <div key={p.id} className="list-item">
              <div>
                <Link className="table-title" to={`/student/projects/${p.id}`}>
                  {p.title}
                </Link>
                <p className="muted small">
                  Version {p.version}, {p.status === "submitted" ? `submitted ${date(p.submitted_at)}` : "draft, not yet evidence"}
                </p>
              </div>
              <State tone={p.status === "submitted" ? "teal" : "line"}>{p.status === "submitted" ? "Submitted" : "Draft"}</State>
            </div>
          ))}
          {skill.certificates.map((c) => (
            <div key={c.id} className="list-item">
              <div>
                <Link className="table-title" to="/student/profile">
                  {c.title}
                </Link>
                <p className="muted small">Certificate, added {date(c.created_at)}</p>
              </div>
              <State tone="line">Certificate</State>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function VerificationDetails({ skillId }: { skillId: string }) {
  const portfolio = usePortfolio()
  const item = portfolio.data?.verified.find((v) => v.skill_id === skillId)
  if (portfolio.isLoading) return <Loading rows={1} />
  if (!item || item.status === "not_assessed")
    return (
      <section className="panel">
        <h2>Verification</h2>
        <p className="muted">
          No verification decision yet. Add a graded assessment, a passed practical task or a reviewed project for this skill.
        </p>
        <Link className="text-link" to="/student/verified">How verification works</Link>
      </section>
    )
  return (
    <section className="panel stack" style={gap(10)}>
      <div className="spread">
        <h2>Verification</h2>
        <State tone={statusTone(item.status)}>
          {statusText(item.status)}{item.level != null ? ` · ${levelText(item.level)}` : ""}
        </State>
      </div>
      <p>{item.explanation}</p>
      {(item.criteria_met?.length ?? 0) > 0 && (
        <p className="small"><strong>Criteria met:</strong> {item.criteria_met!.join(" | ")}</p>
      )}
      {(item.criteria_missed?.length ?? 0) > 0 && (
        <p className="small"><strong>Still needed:</strong> {item.criteria_missed!.join(" | ")}</p>
      )}
      {item.limitations && <p className="small muted">Limitations: {item.limitations}</p>}
      <Link className="text-link" to="/student/verified">Open full evidence and appeal options</Link>
    </section>
  )
}

function ClaimEditor({ skill }: { skill: ClaimedSkill }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [level, setLevel] = useState(skill.claimed_level)
  const [years, setYears] = useState(skill.years_experience?.toString() ?? "")
  const [note, setNote] = useState(skill.experience_note ?? "")
  const [error, setError] = useState<string | null>(null)
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["evidence"] })
    qc.invalidateQueries({ queryKey: ["skill-history", skill.skill_id] })
    qc.invalidateQueries({ queryKey: ["student-summary"] })
  }
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("student_skills")
        .update({ claimed_level: level, years_experience: years ? Number(years) : null, experience_note: note.trim() || null })
        .eq("skill_id", skill.skill_id)
        .eq("student_id", skill.student_id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("student_skills").delete().eq("skill_id", skill.skill_id).eq("student_id", skill.student_id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      refresh()
      navigate("/student/skills")
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const y = Number(years)
    if (years && (Number.isNaN(y) || y < 0 || y > 40)) return setError("Years of experience must be between 0 and 40.")
    setError(null)
    save.mutate()
  }

  return (
    <form className="panel form" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>Your claim</h2>
      </div>
      <SelectField
        label="Claimed level"
        hint={levelHint[level]}
        value={String(level)}
        onChange={(e) => setLevel(Number(e.target.value))}
        options={[1, 2, 3, 4].map((n) => [String(n), `${n} · ${levelLabel[n]}`])}
      />
      <TextField label="Years of experience" optional inputMode="decimal" value={years} onChange={(e) => setYears(e.target.value)} maxLength={4} />
      <TextArea label="Where you've used it" optional rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      {(error || save.error || remove.error) && <Notice tone="error">{error ?? save.error?.message ?? remove.error?.message}</Notice>}
      {save.isSuccess && <Notice tone="success">Claim updated.</Notice>}
      <div className="row">
        <Submit pending={save.isPending}>Save</Submit>
        <Button
          type="button"
          variant="ghost"
          disabled={remove.isPending}
          onClick={() => {
            if (window.confirm(`Remove ${skill.name} from your profile? Linked projects stay as they are.`)) remove.mutate()
          }}
        >
          Remove skill
        </Button>
      </div>
    </form>
  )
}
