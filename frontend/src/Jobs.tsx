import { useState } from "react"
import { ArrowLeft, ArrowRight, MapPin } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Checkbox } from "@/components/ui/checkbox"
import { Action, Choice, Intro, LocalNotice, None, Note, TextField } from "./shared"
import { useDemo } from "./demo"
import { dateNow, navigate, shareSummary, type Job, type Application } from "./data"

const all = "All work modes"
let lastQuery = "",
  lastMode = all
export function Jobs({
  id,
  student = false,
  apply = false,
}: {
  id: string
  student?: boolean
  apply?: boolean
}) {
  const { state } = useDemo()
  const [query, setQuery] = useState(lastQuery),
    [mode, setMode] = useState(lastMode)
  const root = student ? "student/jobs" : "jobs"
  if (id) {
    const job = state.jobs.find((j) => j.id === id)
    if (!job || state.closed.includes(id))
      return (
        <None title="This job is closed" action={<Action to={root}>Browse open jobs</Action>}>
          The employer is no longer accepting applications.
        </None>
      )
    const applied = state.applications.find((a) => a.jobId === id)
    if (student && apply && !applied) return <Apply job={job} />
    return (
      <div className="flow">
        <a className="text-link" href={"#/" + root}>
          <ArrowLeft size={18} /> All jobs
        </a>
        <Intro title={job.role}>
          {job.company} · {job.location} · {job.mode}
        </Intro>
        <div className="split">
          <div className="flow">
            <h2>About the role</h2>
            <p>{job.description}</p>
            <h2>{student ? "Your evidence against the requirements" : "Required skills"}</h2>
            <div className="records">
              {job.skills.map((skill) => (
                <div className="record" key={skill}>
                  <strong>{skill}</strong>
                  {student ? (
                    <p>
                      {skill.toLowerCase() === "python"
                        ? "Working · CSV import supported by project evidence."
                        : skill.toLowerCase() === "git"
                          ? "In review · A knowledge result is available."
                          : "No assessed project evidence available for this requirement."}
                    </p>
                  ) : (
                    <span className="subtle">Working proficiency</span>
                  )}
                </div>
              ))}
            </div>
            <p>Preferred · {job.preferred}</p>
            {student && (
              <a className="text-link" href="#/student/reports/python">
                Review the example report
              </a>
            )}
          </div>
          <aside className="side-content flow">
            <h3>Application</h3>
            <p>Fictional opening for a local demonstration.</p>
            {applied && student ? (
              <>
                <Badge variant="secondary">{applied.history.at(-1)?.stage}</Badge>
                <Action to="student/applications">View application</Action>
              </>
            ) : student ? (
              <Action to={root + "/" + id + "/apply"} arrow>
                Review application
              </Action>
            ) : (
              <Action to={"signin/" + id} arrow>
                Sign in to apply
              </Action>
            )}
          </aside>
        </div>
      </div>
    )
  }
  const jobs = state.jobs.filter(
    (job) =>
      !state.closed.includes(job.id) &&
      (mode === all || mode === job.mode) &&
      [job.role, job.location, job.company, job.preferred, ...job.skills]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  return (
    <div className="flow">
      <Intro title="Find jobs">
        Explore fictional openings across India. Search by role, skill, city or employer.
      </Intro>
      <FieldGroup className="filters">
        <TextField
          type="search"
          label="Search jobs"
          placeholder="Try Python or Hubballi"
          value={query}
          onChange={(e) => setQuery((lastQuery = e.target.value))}
        />
        <Choice
          label="Work mode"
          value={mode}
          items={[all, "Remote", "Hybrid", "On-site"]}
          onChange={(e) => setMode((lastMode = e.target.value))}
        />
      </FieldGroup>
      <p role="status" className="subtle">
        {jobs.length} {jobs.length === 1 ? "opening" : "openings"}
      </p>
      <div className="records">
        {jobs.map((job) => (
          <a className="record linked spread" key={job.id} href={"#/" + root + "/" + job.id}>
            <div className="flow compact">
              <h3>{job.role}</h3>
              <p className="scope">
                {job.company} <MapPin /> {job.location} · {job.mode}
              </p>
              <div className="actions">
                {job.skills.map((s) => (
                  <Badge key={s} variant="secondary">
                    {s}
                  </Badge>
                ))}
              </div>
            </div>
            <ArrowRight aria-hidden="true" />
          </a>
        ))}
      </div>
      {!jobs.length && (
        <None
          title="No matching openings"
          action={
            <Button
              variant="outline"
              onClick={() => {
                setMode((lastMode = all))
                setQuery((lastQuery = ""))
              }}
            >
              Clear filters
            </Button>
          }
        >
          Try a broader skill or choose all work modes.
        </None>
      )}
    </div>
  )
}

function Apply({ job }: { job: Job }) {
  const { state, update } = useDemo()
  const [share, setShare] = useState(false),
    [permission, setPermission] = useState(false)
  const [resume, setResume] = useState("Sample student CV")
  return (
    <div className="flow form-width">
      <Intro title="Review application">
        {job.role} · {job.company}
      </Intro>
      <p>
        The employer will receive your display name, area of study and selected materials for this role
        only. Discovery settings stay unchanged.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (
            !permission ||
            state.applications.some((a) => a.jobId === job.id) ||
            state.closed.includes(job.id)
          )
            return
          const entry: Application = {
            jobId: job.id,
            share,
            resume,
            name: state.name,
            education: state.education,
            history: [{ stage: "Applied", date: dateNow() }],
          }
          update(
            { applications: [entry, ...state.applications] },
            "Demo application saved for " + job.role,
          )
          navigate("student/applications/" + job.id)
        }}
      >
        <FieldGroup>
          <Choice
            label="CV"
            items={["Sample student CV", "No CV"]}
            value={resume}
            onChange={(e) => setResume(e.target.value)}
          />
          <Field orientation="horizontal">
            <Checkbox id="summary" checked={share} onCheckedChange={(v) => setShare(v === true)} />
            <FieldLabel htmlFor="summary">Include Python summary · Library loans v2</FieldLabel>
          </Field>
          <div className="bracket">
            <strong>
              {state.name} · {state.education}
            </strong>
            <p>{resume}</p>
            {share ? <p>{shareSummary}</p> : <p>Report and source files stay private.</p>}
          </div>
          <Field orientation="horizontal">
            <Checkbox
              id="allow"
              checked={permission}
              onCheckedChange={(v) => setPermission(v === true)}
            />
            <FieldLabel htmlFor="allow">
              Share this selection with {job.company} for this demo application.
            </FieldLabel>
          </Field>
          <LocalNotice />
          <div className="actions">
            <Button type="submit" disabled={!permission}>
              Send application
            </Button>
            <Action outline to={"student/jobs/" + job.id}>
              Cancel
            </Action>
          </div>
        </FieldGroup>
      </form>
    </div>
  )
}

export function Applications({ receipt }: { receipt: string }) {
  const { state, update } = useDemo()
  return (
    <div className="flow">
      <Intro title="Applications">Your local submissions and their history.</Intro>
      {state.applications.some((a) => a.jobId === receipt) && (
        <Note title="Demo application saved" success>
          Only the materials you selected are visible in the local application.
        </Note>
      )}
      {!state.applications.length && (
        <None title="No applications yet" action={<Action to="student/jobs">Find jobs</Action>}>
          Choose an opening and review exactly what you share.
        </None>
      )}
      {state.applications.map((a) => {
        const job = state.jobs.find((j) => j.id === a.jobId)!
        const status = a.history.at(-1)!.stage
        return (
          <article className="record flow" key={a.jobId}>
            <div className="spread">
              <h2>{job.role}</h2>
              <Badge variant="secondary">{status}</Badge>
            </div>
            <p>
              {job.company} · {a.resume} · {a.share ? "Python summary included" : "No report shared"}
            </p>
            <ol className="timeline">
              {a.history.map((h, i) => (
                <li key={i}>
                  {h.stage} · {h.date}
                </li>
              ))}
            </ol>
            {!["Not selected", "Withdrawn"].includes(status) && (
              <div>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Withdraw this local application? The employer demo will no longer display your materials.",
                      )
                    )
                      return
                    update(
                      {
                        applications: state.applications.map((x) =>
                          x === a
                            ? { ...x, history: [...x.history, { stage: "Withdrawn", date: dateNow() }] }
                            : x,
                        ),
                      },
                      "Application withdrawn for " + job.role,
                    )
                  }}
                >
                  Withdraw application
                </Button>
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
