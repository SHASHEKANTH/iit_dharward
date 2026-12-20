import { useEffect, useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FileText, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { bytes, date, languages, workMode } from "@/lib/format"
import { checkFile, documentFileRule, mimeFor, openPrivateFile, storageKey, upload } from "@/lib/files"
import { useSkillLibrary } from "@/lib/skills"
import { educationLevels, usePublishedRoles } from "@/lib/roles"
import type { Enums } from "@/lib/database.types"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextArea, TextField } from "@/ui"

const employment: [string, string][] = [
  ["internship", "Internship"],
  ["full_time", "Full-time"],
  ["part_time", "Part-time"],
  ["contract", "Contract"],
]

function useProfile() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["student-profile", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from("student_profiles").select("*").single()
      if (error) throw new Error(explain(error))
      return data
    },
  })
}

export function StudentProfile() {
  const profile = useProfile()
  return (
    <>
      <PageHead
        title="Profile"
        intro="Recruiters see these details only when you apply to their job, or later if you choose to be discoverable."
      />
      {profile.isLoading ? (
        <Loading rows={5} />
      ) : profile.error ? (
        <LoadError error={profile.error} retry={() => profile.refetch()} />
      ) : (
        <div className="stack" style={gap(20)}>
          <ProfileForm profile={profile.data!} />
          <GoalSkills />
          <Documents />
        </div>
      )}
    </>
  )
}

type Profile = NonNullable<ReturnType<typeof useProfile>["data"]>

const splitList = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

const httpsUrl = (v: string) => !v || /^https:\/\/[^\s]+\.[^\s]+/.test(v)
const githubUrl = (v: string) => !v || /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/?$/.test(v)

function ProfileForm({ profile }: { profile: Profile }) {
  const { account, session } = useAuth()
  const qc = useQueryClient()
  const [name, setName] = useState(account?.display_name ?? "")
  const [f, setF] = useState({
    college: profile.college ?? "",
    course: profile.course ?? "",
    specialisation: profile.specialisation ?? "",
    graduation_year: profile.graduation_year?.toString() ?? "",
    education: profile.education ?? "",
    location: profile.location ?? "",
    target_role_id: profile.target_role_id ?? "",
    education_level: profile.education_level ?? "",
    interests: (profile.interests ?? []).join(", "),
    about: profile.about ?? "",
    experience: profile.experience ?? "",
    github_url: profile.github_url ?? "",
    portfolio_url: profile.portfolio_url ?? "",
    preferred_language: profile.preferred_language,
    preferred_locations: profile.preferred_locations.join(", "),
    preferred_work_modes: profile.preferred_work_modes,
    employment_types: profile.employment_types,
    available_from: profile.available_from ?? "",
    open_to_relocation: profile.open_to_relocation,
    discoverable: profile.discoverable,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const roles = usePublishedRoles()
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const toggle = <K extends "preferred_work_modes" | "employment_types">(k: K, value: string) =>
    setF({
      ...f,
      [k]: (f[k] as string[]).includes(value) ? (f[k] as string[]).filter((v) => v !== value) : [...f[k], value],
    })

  const save = useMutation({
    mutationFn: async () => {
      const year = f.graduation_year ? Number(f.graduation_year) : null
      const locations = f.preferred_locations
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
      const { error } = await supabase
        .from("student_profiles")
        .update({
          college: f.college.trim() || null,
          course: f.course.trim() || null,
          specialisation: f.specialisation.trim() || null,
          graduation_year: year,
          education: f.education.trim() || null,
          location: f.location.trim() || null,
          target_role_id: f.target_role_id || null,
          education_level: f.education_level || null,
          interests: splitList(f.interests),
          about: f.about.trim() || null,
          experience: f.experience.trim() || null,
          github_url: f.github_url.trim().replace(/\/$/, "") || null,
          portfolio_url: f.portfolio_url.trim() || null,
          preferred_language: f.preferred_language,
          preferred_locations: locations,
          preferred_work_modes: f.preferred_work_modes as Enums<"work_mode">[],
          employment_types: f.employment_types,
          available_from: f.available_from || null,
          open_to_relocation: f.open_to_relocation,
          discoverable: f.discoverable,
        })
        .eq("user_id", profile.user_id)
      if (error) throw new Error(explain(error))
      if (name.trim() && name.trim() !== account?.display_name) {
        const r = await supabase.from("users").update({ display_name: name.trim() }).eq("id", session!.user.id)
        if (r.error) throw new Error(explain(r.error))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["student-profile"] })
      qc.invalidateQueries({ queryKey: ["account"] })
      qc.invalidateQueries({ queryKey: ["student-summary"] })
      qc.invalidateQueries({ queryKey: ["skill-profile"] })
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = "Enter your name."
    const year = Number(f.graduation_year)
    if (f.graduation_year && (!Number.isInteger(year) || year < 1980 || year > 2040))
      next.graduation_year = "Enter a year between 1980 and 2040."
    if (!githubUrl(f.github_url.trim())) next.github_url = "Use your profile address, like https://github.com/yourname"
    if (!httpsUrl(f.portfolio_url.trim())) next.portfolio_url = "Use a full address starting with https://"
    if (f.preferred_locations.split(",").filter((s) => s.trim()).length > 10) next.preferred_locations = "List up to 10 places."
    const interests = splitList(f.interests)
    if (interests.length > 10 || interests.join("").length > 400) next.interests = "List up to 10 short interests."
    setErrors(next)
    if (Object.keys(next).length === 0) save.mutate()
  }

  return (
    <form className="panel form" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>About you</h2>
      </div>
      <div className="form-grid">
        <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={80} autoComplete="name" />
        <TextField label="Where you live" optional value={f.location} onChange={set("location")} maxLength={120} hint="City and state, for example Hubballi, Karnataka" />
        <SelectField
          label="Career role you're aiming for"
          optional
          value={f.target_role_id}
          onChange={set("target_role_id")}
          disabled={roles.isLoading}
          hint={
            roles.error
              ? "Career roles couldn't load. Try again later."
              : roles.data?.length === 0
                ? "HI Skill hasn't published any career roles yet."
                : "Your skill profile compares your results with what this role needs."
          }
          options={[
            ["", "Not chosen"],
            ...(roles.data ?? []).map((r) => [r.id, r.name] as [string, string]),
            ...(f.target_role_id && !roles.data?.some((r) => r.id === f.target_role_id)
              ? [[f.target_role_id, (profile.target_role ?? "Current role") + " (no longer offered)"] as [string, string]]
              : []),
          ]}
        />
        <SelectField
          label="Language you prefer"
          hint="You can answer assessments and the viva in this language. It never affects scores."
          value={f.preferred_language}
          onChange={set("preferred_language")}
          options={Object.entries(languages)}
        />
        <TextField
          className="span-2"
          label="Career interests"
          optional
          value={f.interests}
          onChange={set("interests")}
          error={errors.interests}
          maxLength={400}
          hint="Separate with commas, for example: data analysis, web apps, cloud"
        />
        <TextArea className="span-2" label="Short introduction" optional value={f.about} onChange={set("about")} maxLength={1000} rows={3} />
      </div>

      <h3 className="form-section">Education</h3>
      <div className="form-grid">
        <TextField label="College or university" optional value={f.college} onChange={set("college")} maxLength={160} hint="Recruiters can't filter or rank by college." />
        <SelectField label="Education level" optional value={f.education_level} onChange={set("education_level")} options={educationLevels} />
        <TextField label="Degree or course" optional value={f.course} onChange={set("course")} maxLength={120} hint="For example BCA, B.E., B.Tech, Diploma" />
        <TextField label="Branch or specialisation" optional value={f.specialisation} onChange={set("specialisation")} maxLength={120} hint="For example Computer Science, Electronics" />
        <TextField
          label="Graduation year"
          optional
          inputMode="numeric"
          value={f.graduation_year}
          onChange={set("graduation_year")}
          error={errors.graduation_year}
          maxLength={4}
        />
        <TextArea className="span-2" label="Other education" optional value={f.education} onChange={set("education")} maxLength={400} rows={2} hint="Certificates, online courses or a previous qualification" />
      </div>

      <h3 className="form-section">Experience and links</h3>
      <div className="form-grid">
        <TextArea className="span-2" label="Work experience" optional value={f.experience} onChange={set("experience")} maxLength={3000} rows={4} hint="Internships, part-time work, volunteering or freelance work. Say what you did." />
        <TextField label="GitHub profile" optional value={f.github_url} onChange={set("github_url")} error={errors.github_url} placeholder="https://github.com/yourname" inputMode="url" />
        <TextField label="Portfolio or website" optional value={f.portfolio_url} onChange={set("portfolio_url")} error={errors.portfolio_url} placeholder="https://" inputMode="url" />
      </div>

      <h3 className="form-section">Job preferences</h3>
      <div className="form-grid">
        <fieldset className="choice-group">
          <legend className="field-label">Work arrangement</legend>
          {(Object.keys(workMode) as Enums<"work_mode">[]).map((m) => (
            <label key={m} className="check">
              <input type="checkbox" checked={f.preferred_work_modes.includes(m)} onChange={() => toggle("preferred_work_modes", m)} />
              {workMode[m]}
            </label>
          ))}
        </fieldset>
        <fieldset className="choice-group">
          <legend className="field-label">Type of work</legend>
          {employment.map(([v, text]) => (
            <label key={v} className="check">
              <input type="checkbox" checked={f.employment_types.includes(v)} onChange={() => toggle("employment_types", v)} />
              {text}
            </label>
          ))}
        </fieldset>
        <TextField label="Preferred places" optional value={f.preferred_locations} onChange={set("preferred_locations")} error={errors.preferred_locations} hint="Separate with commas, for example Bengaluru, Pune, Remote" />
        <TextField label="Available from" optional type="date" value={f.available_from} onChange={set("available_from")} />
        <label className="check span-2">
          <input type="checkbox" checked={f.open_to_relocation} onChange={(e) => setF({ ...f, open_to_relocation: e.target.checked })} />
          I'm open to moving for the right job
        </label>
      </div>

      <h3 className="form-section">Visibility</h3>
      <label className="check">
        <input type="checkbox" checked={f.discoverable} onChange={(e) => setF({ ...f, discoverable: e.target.checked })} />
        <span>
          Let verified employers find my profile in candidate search
          <span className="field-hint">
            Off by default. Candidate search isn't open yet; when it opens, only students who turned this on will
            appear. Private files are never shown in search.
          </span>
        </span>
      </label>

      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      {save.isSuccess && !save.isPending && <Notice tone="success">Profile saved.</Notice>}
      <div className="row">
        <Submit pending={save.isPending}>Save profile</Submit>
      </div>
    </form>
  )
}

function Documents() {
  const { session } = useAuth()
  const qc = useQueryClient()
  const [adding, setAdding] = useState<null | "resume" | "certificate">(null)
  const docs = useQuery({
    queryKey: ["student-documents", session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_documents")
        .select("*, skills(name)")
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return data
    },
  })
  const remove = useMutation({
    mutationFn: async (doc: { id: string; storage_key: string }) => {
      const s = await supabase.storage.from(documentFileRule.bucket).remove([doc.storage_key])
      if (s.error) throw new Error(s.error.message)
      const { error } = await supabase.from("student_documents").delete().eq("id", doc.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["student-documents"] })
      qc.invalidateQueries({ queryKey: ["evidence"] })
    },
  })
  const [openError, setOpenError] = useState<string | null>(null)

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Resume and certificates</h2>
        <div className="row" style={gap(8)}>
          <Button variant="outline" size="sm" onClick={() => setAdding("resume")}>
            <Upload aria-hidden /> Add resume
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAdding("certificate")}>
            <Upload aria-hidden /> Add certificate
          </Button>
        </div>
        <p>Stored privately. Only you can open them. You choose which resume to share when you apply.</p>
      </div>
      {docs.isLoading ? (
        <Loading rows={2} />
      ) : docs.error ? (
        <LoadError error={docs.error} retry={() => docs.refetch()} />
      ) : docs.data!.length === 0 ? (
        <Empty title="No documents yet">Add your resume, and certificates for courses or exams you've passed.</Empty>
      ) : (
        <div className="list">
          {docs.data!.map((d) => (
            <div key={d.id} className="list-item">
              <div className="row" style={gap(12)}>
                <FileText size={20} aria-hidden className="muted" />
                <div>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      openPrivateFile(documentFileRule.bucket, d.storage_key, d.file_name).catch((e: Error) => setOpenError(e.message))
                    }
                  >
                    {d.title}
                  </button>
                  <p className="muted small">
                    {[d.issuer, d.issued_on && `issued ${date(d.issued_on)}`, d.skills?.name && `for ${d.skills.name}`, bytes(d.bytes)]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
              </div>
              <div className="row" style={gap(8)}>
                <State tone="line">{d.kind === "resume" ? "Resume" : d.kind === "certificate" ? "Certificate" : "Document"}</State>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${d.title}`}
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`Delete "${d.title}"? This can't be undone.`)) remove.mutate(d)
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {(openError || remove.error) && <Notice tone="error">{openError ?? remove.error?.message}</Notice>}
      <AddDocument kind={adding} onClose={() => setAdding(null)} />
    </section>
  )
}

function AddDocument({ kind, onClose }: { kind: null | "resume" | "certificate"; onClose: () => void }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const library = useSkillLibrary()
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState("")
  const [issuer, setIssuer] = useState("")
  const [issued, setIssued] = useState("")
  const [skill, setSkill] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (kind) {
      setFile(null)
      setTitle(kind === "resume" ? "Resume" : "")
      setIssuer("")
      setIssued("")
      setSkill("")
      setError(null)
    }
  }, [kind])

  const save = useMutation({
    mutationFn: async () => {
      const uid = session!.user.id
      const key = storageKey(uid, kind!, file!.name)
      await upload(documentFileRule.bucket, key, file!)
      const { error } = await supabase.from("student_documents").insert({
        student_id: uid,
        kind: kind!,
        title: title.trim(),
        issuer: issuer.trim() || null,
        issued_on: issued || null,
        skill_id: skill || null,
        file_name: file!.name,
        storage_key: key,
        bytes: file!.size,
        mime: mimeFor(file!.name),
      })
      if (error) {
        await supabase.storage.from(documentFileRule.bucket).remove([key])
        throw new Error(explain(error))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["student-documents"] })
      qc.invalidateQueries({ queryKey: ["evidence"] })
      onClose()
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!file) return setError("Choose a file.")
    const problem = checkFile(file, documentFileRule)
    if (problem) return setError(problem)
    if (!title.trim()) return setError("Give the document a title.")
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind === "resume" ? "Add a resume" : "Add a certificate"}</DialogTitle>
          <DialogDescription>{documentFileRule.describe}. Only you can open it.</DialogDescription>
        </DialogHeader>
        <form className="form" onSubmit={submit} noValidate>
          <label className="dropzone">
            <Upload aria-hidden />
            <strong>{file ? file.name : "Choose a file"}</strong>
            <span className="muted small">{file ? bytes(file.size) : documentFileRule.describe}</span>
            <input
              ref={fileRef}
              type="file"
              className="sr-only"
              accept={documentFileRule.extensions.map((e) => "." + e).join(",")}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
          {kind === "certificate" && (
            <>
              <TextField label="Issued by" optional value={issuer} onChange={(e) => setIssuer(e.target.value)} maxLength={160} />
              <TextField label="Date issued" optional type="date" value={issued} onChange={(e) => setIssued(e.target.value)} />
              <SelectField
                label="Skill it relates to"
                optional
                hint="Links the certificate to that skill as evidence to review."
                value={skill}
                onChange={(e) => setSkill(e.target.value)}
                options={[["", "None"], ...(library.data?.skills ?? []).map((s) => [s.id, s.name] as [string, string])]}
              />
            </>
          )}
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

/* Skills the student wants to develop. Choosing one doesn't claim it; it marks
   it as a learning goal on the skill profile. */
function GoalSkills() {
  const { session } = useAuth()
  const qc = useQueryClient()
  const library = useSkillLibrary()
  const goals = useQuery({
    queryKey: ["goal-skills", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from("student_goal_skills").select("skill_id, skills(name)").order("created_at")
      if (error) throw new Error(explain(error))
      return data
    },
  })
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["goal-skills"] })
    qc.invalidateQueries({ queryKey: ["skill-profile"] })
  }
  const add = useMutation({
    mutationFn: async (skill: string) => {
      const { error } = await supabase.from("student_goal_skills").insert({ student_id: session!.user.id, skill_id: skill })
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: async (skill: string) => {
      const { error } = await supabase.from("student_goal_skills").delete().eq("student_id", session!.user.id).eq("skill_id", skill)
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const [choice, setChoice] = useState("")
  const chosen = new Set((goals.data ?? []).map((g) => g.skill_id))
  const options = (library.data?.skills ?? []).filter((s) => !chosen.has(s.id))
  const full = chosen.size >= 15

  return (
    <section className="panel stack" style={gap(12)} aria-labelledby="goal-skills">
      <div className="panel-head">
        <h2 id="goal-skills">Skills you want to develop</h2>
        <p>Up to 15. These are learning goals, not claims. Your skill profile shows them alongside your target role.</p>
      </div>
      {goals.isLoading || library.isLoading ? (
        <Loading rows={1} />
      ) : goals.error || library.error ? (
        <LoadError error={goals.error ?? library.error} retry={() => { goals.refetch(); library.refetch() }} />
      ) : (
        <>
          {(add.error || remove.error) && <Notice tone="error">{(add.error ?? remove.error)!.message}</Notice>}
          {goals.data!.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No skills chosen yet.</p>
          ) : (
            <ul className="chips" aria-label="Chosen skills">
              {goals.data!.map((g) => (
                <li key={g.skill_id}>
                  <State tone="line">
                    {g.skills?.name}{" "}
                    <button
                      type="button"
                      className="chip-remove"
                      aria-label={`Remove ${g.skills?.name}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(g.skill_id)}
                    >
                      ×
                    </button>
                  </State>
                </li>
              ))}
            </ul>
          )}
          {!full && (
            <form
              className="row"
              style={{ alignItems: "end", ...gap(12) }}
              onSubmit={(e) => {
                e.preventDefault()
                if (choice) add.mutate(choice, { onSuccess: () => setChoice("") })
              }}
            >
              <SelectField
                label="Add a skill to develop"
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
                options={[["", "Choose a skill"], ...options.map((s) => [s.id, s.name] as [string, string])]}
              />
              <Submit pending={add.isPending} disabled={!choice}>
                Add
              </Submit>
            </form>
          )}
        </>
      )}
    </section>
  )
}
