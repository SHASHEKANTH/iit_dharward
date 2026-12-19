import { useState } from "react"
import { LockKeyhole, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Action, Area, Intro, Note, Reveal } from "./shared"
import { useDemo } from "./demo"
import { reportFor, reports } from "./data"

export function Source({ report }: { report: (typeof reports)[number] }) {
  return (
    <Reveal
      trigger={
        <button type="button" className="text-link">
          {report.source}
        </button>
      }
      title={report.source}
      description={"Library loans · " + report.title + " · Example evidence"}
    >
      <pre>{report.snippet}</pre>
      <p>{report.detail}</p>
      <p className="small subtle">{report.limit}</p>
    </Reveal>
  )
}

export function Report({ id }: { id: string }) {
  const { state, update } = useDemo()
  const report = reportFor(id)
  const [review, setReview] = useState(false)
  const [note, setNote] = useState("")
  const request = state.reviews.find((r) => r.skill === report.id)
  const attempt = state.attempts[report.id]
  return (
    <>
      <Intro title="Skill report">
        <div className="actions">
          <span>Library loans · Version 2</span>
          <a className="scope" href="#/student/privacy">
            {state.discover && id === "python" ? (
              <>
                <Users />
                Summary shared
              </>
            ) : (
              <>
                <LockKeyhole />
                Only you
              </>
            )}
          </a>
        </div>
      </Intro>
      <nav className="tabs" aria-label="Report skills">
        {reports.map((s) => (
          <a
            href={"#/student/reports/" + s.id}
            aria-current={s.id === report.id ? "page" : undefined}
            key={s.id}
          >
            {s.title}
          </a>
        ))}
      </nav>
      <div className="split report-layout">
        <section className="flow">
          <h2 className="feature-title">{report.title}</h2>
          <div className="finding">
            <h3>Provisional AI finding</h3>
            <p>{report.finding}</p>
          </div>
          <dl className="levels">
            <dt>Claimed</dt>
            <dd>{report.claim}</dd>
            <dt>Evidence-supported</dt>
            <dd>{report.level}</dd>
          </dl>
          <dl className="measures">
            {["Knowledge", "Practical", "Viva"].map((key, i) => (
              <div key={key} className="spread">
                <dt>{key}</dt>
                <dd>{report.marks[i]}</dd>
              </div>
            ))}
          </dl>
          <div className="finding">
            <h3>Limits and confidence</h3>
            <p>{report.limit}</p>
          </div>
          {request ? (
            <Note title={request.resolution ? "Review complete" : "Review requested"} success>
              {request.resolution || "A request is waiting in the local admin queue."}
            </Note>
          ) : review ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                update(
                  {
                    reviews: [...state.reviews, { skill: report.id, note: note.trim(), resolution: "" }],
                  },
                  "Review requested for " + report.title,
                )
                setReview(false)
              }}
            >
              <FieldGroup>
                <Area
                  required
                  label="What should we review?"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={700}
                />
                <div className="actions">
                  <Button disabled={!note.trim()}>Submit review request</Button>
                  <Button type="button" variant="outline" onClick={() => setReview(false)}>
                    Cancel
                  </Button>
                </div>
              </FieldGroup>
            </form>
          ) : (
            <div>
              <Button variant="outline" onClick={() => setReview(true)}>
                Request review
              </Button>
            </div>
          )}
        </section>
        <aside className="side-content flow">
          <div className="bracket">
            <Source report={report} />
          </div>
          <h3>Next step</h3>
          <p>{report.next}</p>
          <div>
            <Action arrow to={"student/assessments/" + report.id}>
              {attempt?.complete
                ? "View practice results"
                : attempt?.step
                  ? "Resume practice"
                  : "Open practice task"}
            </Action>
          </div>
          <p className="small subtle">
            Fictional example · Practice results stay separate from the original report.
          </p>
        </aside>
      </div>
    </>
  )
}
