import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Action, Area, Choice, Intro, None, Note, Reveal, TextField } from "./shared"
import { useDemo } from "./demo"
import { company, dateNow, navigate, reportFor, stages, type Stage } from "./data"

type Person = { id: string; work: string; python: string; sql: string; git: string; source: string }
const people: Person[] = [
  {
    id: "A",
    work: "Library loans",
    python: "Working",
    sql: "Evidence unavailable",
    git: "In review",
    source: "A CSV import preserved quoted titles. The empty-title test failed. Provisional AI finding.",
  },
  {
    id: "B",
    work: "Stock ledger",
    python: "Beginner",
    sql: "Working",
    git: "Evidence unavailable",
    source:
      "A grouped SQL query reconciled item totals. The Python import required step-by-step guidance.",
  },
  {
    id: "C",
    work: "Bus routes",
    python: "Working",
    sql: "Working",
    git: "Beginner",
    source: "Parsed stop data, then joined route and timetable records. No evidence on large inputs.",
  },
]
const personal: Person = {
  ...people[0],
  id: "L",
  source:
    "Shared Python summary only. Quoted titles were preserved. The empty-title check failed. Provisional AI finding.",
  git: "Evidence unavailable",
}
function Shortlist({ person }: { person: Person }) {
  const { state, update } = useDemo()
  const [reason, setReason] = useState("")
  const saved = state.shortlist[person.id]
  const [editing, setEditing] = useState(false)
  if (saved)
    return (
      <div className="flow compact">
        <p>Shortlisted · {saved}</p>
        <div>
          <Button
            variant="outline"
            onClick={() => {
              const copy = { ...state.shortlist }
              delete copy[person.id]
              update({ shortlist: copy }, "Shortlist entry removed")
            }}
          >
            Remove from shortlist
          </Button>
        </div>
      </div>
    )
  if (!editing)
    return (
      <Button variant="outline" onClick={() => setEditing(true)}>
        Shortlist
      </Button>
    )
  return (
    <form
      className="form-width"
      onSubmit={(e) => {
        e.preventDefault()
        if (reason.trim())
          update(
            { shortlist: { ...state.shortlist, [person.id]: reason.trim() } },
            "Candidate " + person.id + " shortlisted",
          )
        setEditing(false)
      }}
    >
      <FieldGroup>
        <TextField
          label="Job-related reason"
          value={reason}
          maxLength={180}
          required
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="actions">
          <Button disabled={!reason.trim()}>Save reason</Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
function Candidates({ saved = false }: { saved?: boolean }) {
  const { state } = useDemo()
  const [filter, setFilter] = useState("All evidence")
  const [selection, setSelection] = useState<string[]>([])
  const [compare, setCompare] = useState(false)
  const records = state.discover ? [...people, personal] : people
  const list = records.filter(
    (p) =>
      (!saved || state.shortlist[p.id]) &&
      (filter === "All evidence" ||
        (filter === "Python at Working" && p.python === "Working") ||
        (filter === "SQL at Working" && p.sql === "Working")),
  )
  const selected = list.filter((p) => selection.includes(p.id))
  return (
    <div className="flow">
      <Intro title={compare ? "Compare candidates" : saved ? "Shortlists" : "Candidate discovery"}>
        Junior Software Developer · Hubballi or remote
      </Intro>
      <p>
        Python and SQL at Working level are required. Git is preferred. The list follows candidate
        reference order.
      </p>
      {compare && selected.length === 2 ? (
        <>
          <div className="comparison">
            {(["python", "sql", "git", "source"] as const).map((k) => (
              <section key={k}>
                <h3>
                  {
                    {
                      python: "Python · Required",
                      sql: "SQL · Required",
                      git: "Git · Preferred",
                      source: "Permitted evidence",
                    }[k]
                  }
                </h3>
                <div>
                  {selected.map((p) => (
                    <div key={p.id}>
                      <strong>Candidate {p.id}</strong>
                      <p>{p[k]}</p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <div>
            <Button variant="outline" onClick={() => setCompare(false)}>
              Back to candidates
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="spread">
            <div>
              <Choice
                label="Evidence filter"
                items={["All evidence", "Python at Working", "SQL at Working"]}
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value)
                  setSelection([])
                }}
              />
            </div>
            <Button disabled={selected.length !== 2} onClick={() => setCompare(true)}>
              Compare ({selected.length}/2)
            </Button>
          </div>
          {!list.length && (
            <None
              title="No candidates here"
              action={
                saved ? (
                  <Action to="recruiter/candidates">Find candidates</Action>
                ) : (
                  <Button onClick={() => setFilter("All evidence")}>Clear filter</Button>
                )
              }
            >
              Save a candidate or adjust the evidence filter.
            </None>
          )}
          <div className="records">
            {list.map((p) => (
              <article className="record flow compact" key={p.id}>
                <Field orientation="horizontal">
                  <Checkbox
                    id={"pick-" + p.id}
                    checked={selection.includes(p.id)}
                    disabled={selection.length >= 2 && !selection.includes(p.id)}
                    onCheckedChange={(v) =>
                      setSelection(v ? [...selection, p.id] : selection.filter((x) => x !== p.id))
                    }
                  />
                  <FieldLabel htmlFor={"pick-" + p.id}>
                    Candidate {p.id} · {p.work}
                  </FieldLabel>
                </Field>
                <p>
                  Python · {p.python} &nbsp; / &nbsp; SQL · {p.sql}
                </p>
                <div className="actions">
                  <Reveal
                    trigger={<Button variant="ghost">Review evidence</Button>}
                    title={"Candidate " + p.id + " · " + p.work}
                    description="Permitted findings for this opening"
                  >
                    <p>{p.source}</p>
                    <p>Git · {p.git}</p>
                    <p className="small subtle">An unavailable result cannot establish a level.</p>
                  </Reveal>
                  <Shortlist person={p} />
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Listings({ admin, create }: { admin: boolean; create: boolean }) {
  const { state, update } = useDemo()
  const [mode, setMode] = useState("Hybrid")
  const list = state.jobs.filter((j) => admin || j.company === company)
  const [draft, setDraft] = useState({
    role: "",
    location: "",
    skills: "",
    preferred: "",
    description: "",
  })
  if (create && !admin)
    return (
      <section className="flow form-width">
        <Intro title="Create job">{company} · Visible only in this demo</Intro>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const skills = [
              ...new Set(
                draft.skills
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              ),
            ]
            if (!skills.length) return
            const job = {
              ...draft,
              role: draft.role.trim(),
              id: "job-" + Date.now(),
              company,
              mode,
              skills,
              preferred: draft.preferred.trim() || "None",
            }
            update({ jobs: [job, ...state.jobs] }, "Published " + job.role)
            navigate("recruiter/jobs")
          }}
        >
          <FieldGroup>
            <TextField
              required
              label="Job title"
              maxLength={80}
              onChange={(e) => setDraft({ ...draft, role: e.target.value })}
            />
            <TextField
              required
              label="City"
              maxLength={60}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            />
            <Choice
              label="Work mode"
              items={["Hybrid", "Remote", "On-site"]}
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            />
            <TextField
              required
              label="Required skills at Working level, comma separated"
              placeholder="Python, SQL"
              maxLength={120}
              onChange={(e) => setDraft({ ...draft, skills: e.target.value })}
            />
            <TextField
              label="Preferred skills"
              maxLength={120}
              onChange={(e) => setDraft({ ...draft, preferred: e.target.value })}
            />
            <Area
              required
              label="What will the person do?"
              maxLength={800}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
            <div className="actions">
              <Button
                disabled={
                  !draft.role.trim() ||
                  !draft.location.trim() ||
                  !draft.skills.replaceAll(",", "").trim() ||
                  !draft.description.trim()
                }
              >
                Publish job
              </Button>
              <Action outline to="recruiter/jobs">
                Cancel
              </Action>
            </div>
          </FieldGroup>
        </form>
      </section>
    )
  return (
    <section className="flow">
      <div className="spread">
        <Intro title="Job openings">{admin ? "All demo listings" : company}</Intro>
        {!admin && <Action to="recruiter/jobs/new">Create job</Action>}
      </div>
      <div className="records">
        {list.map((j) => {
          const closed = state.closed.includes(j.id)
          return (
            <article className="record spread" key={j.id}>
              <div>
                <h3>{j.role}</h3>
                <p>
                  {j.company} · {j.location} · {closed ? "Closed" : "Open"}
                </p>
              </div>
              <div className="actions">
                {!closed && (
                  <a className="text-link" href={"#/jobs/" + j.id}>
                    Preview
                  </a>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    if (
                      !closed &&
                      !window.confirm(
                        "Close this demo job to new applications? Existing applications are kept.",
                      )
                    )
                      return
                    update(
                      {
                        closed: closed
                          ? state.closed.filter((i) => i !== j.id)
                          : [...state.closed, j.id],
                      },
                      (closed ? "Reopened " : "Closed ") + j.role,
                    )
                  }}
                >
                  {closed ? "Reopen" : "Close job"}
                </Button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function Inbox() {
  const { state, update } = useDemo()
  const apps = state.applications.filter((app) =>
    state.jobs.some((j) => j.id === app.jobId && j.company === company),
  )
  return (
    <section className="flow">
      <Intro title="Applications">{company} · Local inbox</Intro>
      {!apps.length && (
        <None title="No applications yet">
          Apply to a Kaveri Systems job from the student demo in this tab to see it here.
        </None>
      )}
      {apps.map((a) => {
        const job = state.jobs.find((j) => j.id === a.jobId)!
        const now = a.history.at(-1)!.stage
        return (
          <article key={a.jobId} className="record flow">
            <div className="spread">
              <h3>{job.role}</h3>
              <Badge variant="secondary">{now}</Badge>
            </div>
            {now !== "Withdrawn" && (
              <>
                <p>
                  {a.name || "Student"} · {a.education || "Area of study unavailable"} · {a.resume}
                </p>
                <p className="bracket">
                  {a.share ? personal.source : "No report shared for this application."}
                </p>
                <form
                  className="actions"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const stage = new FormData(e.currentTarget).get("stage") as Stage
                    if (
                      now !== stage &&
                      window.confirm("Show “" + stage + "” on the student’s application timeline?")
                    )
                      update(
                        {
                          applications: state.applications.map((x) =>
                            x === a ? { ...x, history: [...x.history, { stage, date: dateNow() }] } : x,
                          ),
                        },
                        "Application status updated to " + stage,
                      )
                  }}
                >
                  <div>
                    <Choice
                      name="stage"
                      label="Student-visible stage"
                      items={stages.slice(0, -1)}
                      defaultValue={now}
                    />
                  </div>
                  <Button>Update stage</Button>
                </form>
              </>
            )}
          </article>
        )
      })}
    </section>
  )
}

export function Hiring({ page, id }: { page: string; id: string }) {
  const { state } = useDemo()
  if (state.suspended.includes(state.recruiter))
    return <Note title="Account suspended">Contact your administrator for access.</Note>
  if (page === "jobs") return <Listings admin={false} create={id === "new"} />
  if (page === "candidates" || page === "shortlists") return <Candidates saved={page === "shortlists"} />
  if (page === "applications") return <Inbox />
  if (page === "company")
    return (
      <div className="flow">
        <Intro title={company}>Sample employer · Hubballi, Karnataka</Intro>
        <p>Building tools for libraries and small businesses across India.</p>
        <p>Assigned username · {state.recruiter}</p>
        <Action outline to="recruiter/jobs">
          Manage jobs
        </Action>
      </div>
    )
  const count = state.applications.filter(
    (a) =>
      a.history.at(-1)?.stage === "Applied" &&
      state.jobs.find((j) => j.id === a.jobId)?.company === company,
  ).length
  return (
    <div className="flow">
      <Intro title="Hiring overview">{company} · Recruiter demo</Intro>
      <div className="task flow">
        <h2>{count ? "Applications awaiting review" : "Junior Software Developer"}</h2>
        <p>
          {count
            ? count + " new application" + (count === 1 ? "" : "s")
            : "Compare Python and SQL evidence against this sample opening. Inspect the work behind each claim."}
        </p>
        <div>
          <Action arrow to={count ? "recruiter/applications" : "recruiter/candidates"}>
            {count ? "Review applications" : "Find candidates"}
          </Action>
        </div>
      </div>
      <h2>Open jobs</h2>
      <div className="records">
        {state.jobs
          .filter((j) => j.company === company && !state.closed.includes(j.id))
          .map((j) => (
            <a key={j.id} className="record linked spread" href="#/recruiter/jobs">
              <strong>{j.role}</strong>
              {j.location}
            </a>
          ))}
      </div>
    </div>
  )
}

function Accounts() {
  const { state, update } = useDemo()
  const [username, setUsername] = useState("")
  const users = ["kaveri.hiring", ...state.extraRecruiters]
  const handle = username.trim().toLowerCase()
  return (
    <div className="form-width flow">
      <Intro title="Recruiter accounts">
        Provision local access for {company}. No passwords are stored or sent.
      </Intro>
      <form
        className="flow"
        onSubmit={(e) => {
          e.preventDefault()
          if (handle && !users.includes(handle)) {
            update(
              { extraRecruiters: [...state.extraRecruiters, handle] },
              "Admin created recruiter " + handle,
            )
            setUsername("")
          }
        }}
      >
        <TextField
          label="New demo username"
          required
          pattern="[a-zA-Z0-9_.]{3,40}"
          hint="Use 3–40 letters, numbers, dots or underscores."
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        {users.includes(handle) && <Note title="Username already assigned" />}
        <div>
          <Button disabled={!handle || users.includes(handle)}>Create recruiter</Button>
        </div>
      </form>
      <div className="records">
        {users.map((user) => {
          const suspended = state.suspended.includes(user)
          return (
            <div key={user} className="record spread">
              <span>
                {user} · {suspended ? "Suspended" : "Active"}
              </span>
              <Button
                variant="outline"
                onClick={() => {
                  if (
                    !window.confirm(
                      (suspended ? "Restore access for " : "Suspend access for ") + user + "?",
                    )
                  )
                    return
                  update(
                    {
                      suspended: suspended
                        ? state.suspended.filter((u) => u !== user)
                        : [...state.suspended, user],
                    },
                    (suspended ? "Activated " : "Suspended ") + user,
                  )
                }}
              >
                {suspended ? "Activate" : "Suspend"}
              </Button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function Admin({ page }: { page: string; id: string }) {
  const { state, update } = useDemo()
  if (page === "accounts") return <Accounts />
  if (page === "jobs") return <Listings admin create={false} />
  if (page === "log")
    return (
      <div className="flow">
        <Intro title="Audit log">Local session activity · Latest first</Intro>
        {state.activity.length ? (
          state.activity.map((event, i) => (
            <p className="record" key={i}>
              {event}
            </p>
          ))
        ) : (
          <p>No recorded actions yet.</p>
        )}
      </div>
    )
  if (page === "support")
    return (
      <div className="flow">
        <Intro title="Support inbox" />
        {state.messages.length ? (
          state.messages.map((m, i) => (
            <article key={i} className="record">
              <h3>{m.topic}</h3>
              <p>{m.message}</p>
            </article>
          ))
        ) : (
          <p>No requests in this local session.</p>
        )}
      </div>
    )
  if (page === "reviews")
    return (
      <div className="form-width flow">
        <Intro title="Report reviews">Responses return to the student’s report in this tab.</Intro>
        {!state.reviews.length && (
          <None title="No open reviews">
            Request a review in the student report to try this workflow.
          </None>
        )}
        {state.reviews.map((r) => (
          <div className="record flow" key={r.skill}>
            <h3>{reportFor(r.skill).title} · Library loans</h3>
            <p>{reportFor(r.skill).finding}</p>
            <p className="bracket">{r.note}</p>
            {r.resolution ? (
              <Note title="Review complete">{r.resolution}</Note>
            ) : (
              <form
                className="flow"
                onSubmit={(e) => {
                  e.preventDefault()
                  const resolution = String(new FormData(e.currentTarget).get("resolution")).trim()
                  if (resolution)
                    update(
                      { reviews: state.reviews.map((x) => (x === r ? { ...x, resolution } : x)) },
                      "Reviewed " + r.skill + " finding",
                    )
                }}
              >
                <Area name="resolution" label="Explain your decision" required maxLength={600} />
                <div>
                  <Button>Resolve review</Button>
                </div>
              </form>
            )}
          </div>
        ))}
      </div>
    )
  return (
    <div className="flow">
      <Intro title="Admin overview">Local demonstration · Session records only</Intro>
      <div className="records">
        {[
          ["reviews", "Report reviews", state.reviews.filter((r) => !r.resolution).length + " open"],
          ["support", "Support inbox", state.messages.length + " requests"],
          ["accounts", "Recruiter accounts", 1 + state.extraRecruiters.length + " assigned"],
          ["jobs", "Jobs", state.jobs.length - state.closed.length + " open"],
          ["log", "Audit log", state.activity.length + " entries"],
        ].map(([link, label, count]) => (
          <a className="record linked spread" key={link} href={"#/admin/" + link}>
            <strong>{label}</strong>
            <span>{count}</span>
          </a>
        ))}
      </div>
    </div>
  )
}
