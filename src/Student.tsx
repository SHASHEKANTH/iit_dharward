import { useState } from "react"
import { ShieldCheck, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Action, Area, Choice, Intro, LocalNotice, Note, Reveal, TextField } from "./shared"
import { Practice } from "./Practice"
import { Report } from "./Report"
import { Applications, Jobs } from "./Jobs"
import { useDemo } from "./demo"
import { navigate, reportFor, shareSummary, type Project } from "./data"

function Dashboard() {
  const { state } = useDemo()
  const inProgress = Object.keys(state.attempts).find((id) => !state.attempts[id].complete)
  const next = inProgress
    ? [
        "Continue " + reportFor(inProgress).title + " practice",
        "Resume your saved practice answers.",
        "Resume practice",
        "assessments/" + inProgress,
      ]
    : state.project.submitted
      ? [
          "Review your project",
          state.project.title + " · See what your submission includes.",
          "Review evidence",
          "projects/review",
        ]
      : state.project.title || state.joined
        ? [
            "Show your part in a project",
            "Describe the problem you solved and the work that was yours.",
            state.project.title ? "Resume draft" : "Add project",
            "projects/new",
          ]
        : [
            "Your skill report is ready",
            "Library loans · See how a practical task and a project file support one Python finding.",
            "View report",
            "reports/python",
          ]
  return (
    <div className="flow">
      <Intro title={"Hello, " + state.name.split(" ")[0]}>Student workspace · {state.education}</Intro>
      <div className="split">
        <section className="flow">
          <div className="task flow">
            <h2>{next[0]}</h2>
            <p>{next[1]}</p>
            <div>
              <Action to={"student/" + next[3]} arrow>
                {next[2]}
              </Action>
            </div>
          </div>
          <h2>Recent work</h2>
          <div className="records">
            <a className="record linked" href="#/student/reports/python">
              <h3>Library loans</h3>
              <p>Sample skill report · Python, SQL and Git</p>
            </a>
            {state.applications.length > 0 ? (
              <a className="record linked" href="#/student/applications">
                <h3>Applications</h3>
                <p>{state.applications[0].history.at(-1)?.stage} · View status</p>
              </a>
            ) : (
              <a className="record linked" href="#/student/assessments">
                <h3>Practice tasks</h3>
                <p>Try a knowledge check, a practical task and a viva.</p>
              </a>
            )}
          </div>
        </section>
        <aside className="side-content flow">
          <h3 className="scope">
            <ShieldCheck />
            Recruiter visibility
          </h3>
          <p>
            {state.discover
              ? "Your sample Python summary is discoverable."
              : "Your profile is private. Applying for a role is a separate choice."}
          </p>
          <a className="text-link" href="#/student/privacy">
            Manage sharing
          </a>
          <h3>Profile</h3>
          <p>{state.skill} · Claimed</p>
          <a className="text-link" href="#/student/profile">
            Edit profile
          </a>
        </aside>
      </div>
    </div>
  )
}

function Profile() {
  const { state, update } = useDemo()
  const [name, setName] = useState(state.name)
  const [education, setEducation] = useState(state.education)
  const [skill, setSkill] = useState(state.skill)
  return (
    <form
      className="form-width flow"
      onSubmit={(e) => {
        e.preventDefault()
        update({ name: name.trim(), education: education.trim(), skill })
        navigate("student/home")
      }}
    >
      <Intro title="Your profile">Your claimed skill is separate from your demonstrated work.</Intro>
      <FieldGroup>
        <TextField
          label="Display name"
          required
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Area of study"
          required
          value={education}
          maxLength={80}
          onChange={(e) => setEducation(e.target.value)}
        />
        <Choice
          label="Claimed skill"
          items={["Python", "SQL", "Git", "JavaScript", "Software testing"]}
          value={skill}
          onChange={(e) => setSkill(e.target.value)}
        />
        <LocalNotice />
        <div>
          <Button disabled={!name.trim() || !education.trim()}>Save changes</Button>
        </div>
      </FieldGroup>
    </form>
  )
}

function Projects({ id }: { id: string }) {
  const { state, update } = useDemo()
  const p = state.project
  function edit(data: Partial<Project>) {
    update({ project: { ...p, ...data, submitted: false } })
  }
  if (id === "new")
    return (
      <form
        className="flow form-width"
        onSubmit={(e) => {
          e.preventDefault()
          navigate("student/projects/review")
        }}
      >
        <Intro title={p.title ? "Edit project" : "Add project"}>
          Describe your own work. This demo keeps one editable project alongside the Library loans
          example.
        </Intro>
        <FieldGroup>
          <TextField
            label="Project title"
            required
            maxLength={80}
            value={p.title}
            placeholder="Campus bus tracker"
            onChange={(e) => edit({ title: e.target.value })}
          />
          <Area
            label="What did you build or change?"
            required
            maxLength={1200}
            value={p.contribution}
            placeholder="I wrote the function that…"
            onChange={(e) => edit({ contribution: e.target.value })}
          />
          <Choice
            label="Skill you used"
            items={["Python", "SQL", "Git", "JavaScript", "Software testing"]}
            value={p.skill}
            onChange={(e) => edit({ skill: e.target.value })}
          />
          <TextField
            type="file"
            label="Supporting files (optional)"
            multiple
            hint="Only filenames are kept in this tab. File contents are never read or uploaded."
            onChange={(e) => {
              edit({
                files: [
                  ...new Set([
                    ...p.files,
                    ...Array.from(e.currentTarget.files || []).map((f) => f.name),
                  ]),
                ],
              })
              e.currentTarget.value = ""
            }}
          />
          {p.files.length > 0 && (
            <div className="records">
              {p.files.map((f, i) => (
                <div className="record spread" key={i}>
                  <span className="scope">
                    <FileText />
                    {f}
                  </span>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => edit({ files: p.files.filter((_, j) => j !== i) })}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="actions">
            <Button disabled={!p.title.trim() || !p.contribution.trim()}>Review submission</Button>
            <Action outline to="student/projects">
              Save draft
            </Action>
          </div>
          <LocalNotice />
        </FieldGroup>
      </form>
    )
  if (id === "review" && p.title.trim() && p.contribution.trim())
    return (
      <section className="form-width flow">
        <Intro title={p.title}>Only you · {p.skill} claimed</Intro>
        <h3>Personal contribution</h3>
        <p>{p.contribution}</p>
        <h3>Evidence selected</h3>
        <p>{p.files.join(", ") || "No files selected."}</p>
        {p.submitted ? (
          <>
            <Note title="Demo submission saved" success>
              Insufficient evidence for a verified level. This prototype records a description and
              filenames only. No AI analysis was run.
            </Note>
            <div className="actions">
              <Action
                to={
                  "student/assessments/" +
                  (p.skill === "Python" || p.skill === "Git" || p.skill === "SQL"
                    ? p.skill.toLowerCase()
                    : "")
                }
              >
                Try sample practice
              </Action>
              <Action outline to="student/projects/new">
                Edit project
              </Action>
            </div>
          </>
        ) : (
          <>
            <Note title="Private project">
              Only the description and filenames are saved locally. The example assessment is available
              separately.
            </Note>
            <div className="actions">
              <Button
                onClick={() => update({ project: { ...p, submitted: true } }, "Demo project submitted")}
              >
                Submit demo project
              </Button>
              <Action outline to="student/projects/new">
                Back to edit
              </Action>
            </div>
          </>
        )}
      </section>
    )
  return (
    <div className="flow">
      <div className="spread">
        <Intro title="Projects">Your work and example evidence.</Intro>
        <Action to="student/projects/new">{p.title ? "Edit project" : "Add project"}</Action>
      </div>
      <div className="records">
        {(p.title || p.contribution || p.files.length > 0) && (
          <a
            href={p.submitted ? "#/student/projects/review" : "#/student/projects/new"}
            className="record linked spread"
          >
            <h3>{p.title || "Untitled project"}</h3>
            <Badge variant="secondary">{p.submitted ? "Submitted" : "Draft"}</Badge>
          </a>
        )}
        <a href="#/student/reports/python" className="record linked spread">
          <div>
            <h3>Library loans</h3>
            <p>Importing and exporting quoted book titles · Python</p>
          </div>
          <Badge variant="secondary">Example report</Badge>
        </a>
      </div>
    </div>
  )
}
function Privacy() {
  const { state, update } = useDemo()
  return (
    <div className="form-width flow">
      <Intro title="Privacy and sharing">Control what appears in recruiter search.</Intro>
      <Field orientation="horizontal">
        <Switch
          id="discover"
          checked={state.discover}
          onCheckedChange={(discover) => update({ discover })}
        />
        <FieldLabel htmlFor="discover">Allow recruiters to discover my Python summary</FieldLabel>
      </Field>
      <Note
        title={state.discover ? "Discoverable in the recruiter demo" : "Hidden from recruiter search"}
      >
        Source files, practice responses, your name and private feedback stay out of search. Your changes
        take effect in this tab.
      </Note>
      <div>
        <Reveal
          trigger={<Button variant="outline">Preview as recruiter</Button>}
          title="Recruiter preview"
          description="This is the discovery view for your example profile."
        >
          {state.discover ? (
            <>
              <h3>Candidate L · Library loans</h3>
              <p>{shareSummary}</p>
            </>
          ) : (
            <p>This profile does not appear in search.</p>
          )}
        </Reveal>
      </div>
      <h2>Individual applications</h2>
      <p>
        Each application has separate sharing permission. Turning off discovery leaves earlier
        applications unchanged. Withdrawing an application hides its materials in the employer demo.
      </p>
      <a className="text-link" href="#/student/applications">
        Review applications
      </a>
    </div>
  )
}
export function Student({ page, id, detail }: { page: string; id: string; detail: string }) {
  switch (page) {
    case "profile":
      return <Profile />
    case "reports":
      return <Report id={id || "python"} />
    case "assessments":
      return <Practice id={id} />
    case "projects":
      return <Projects id={id} />
    case "jobs":
      return <Jobs id={id} student apply={detail === "apply"} />
    case "applications":
      return <Applications receipt={id} />
    case "privacy":
      return <Privacy />
    default:
      return <Dashboard />
  }
}
