import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { date, dateTime } from "@/lib/format"
import {
  evidenceTypeText,
  levelText,
  outcomeText,
  projectTypeLabels,
  summaryCounts,
  usePortfolio,
} from "@/lib/evidence"
import { StatTile } from "@/pages/portal"
import { Empty, gap, LoadError, Loading as Rows, PageHead, State } from "@/ui"

export function StudentPortfolio() {
  const portfolio = usePortfolio()
  if (portfolio.isLoading) return <Rows rows={4} />
  if (portfolio.error) return <LoadError error={portfolio.error} retry={() => portfolio.refetch()} />
  const data = portfolio.data!
  const counts = summaryCounts(data)
  const assessments = data.evidence.filter((e) => e.evidence_type === "knowledge_assessment")
  return (
    <>
      <PageHead
        title="Evidence portfolio"
        intro="Every record behind your claimed and verified skills. Claimed skills stay self-declared until evidence supports them."
        actions={
          <Button asChild variant="outline">
            <Link to="/student/reports">My reports</Link>
          </Button>
        }
      />
      <div className="stack" style={gap(20)}>
        <div className="stats">
          <StatTile label="Claimed skills" value={counts.claimed} detail="Self-declared" to="/student/skills" />
          <StatTile label="Verified skills" value={counts.verified} detail="Supported by evidence" to="/student/verified" />
          <StatTile label="Waiting for review" value={counts.review} detail="Submitted evidence" to="/student/verified" />
          <StatTile label="Needs action" value={counts.action} detail="More evidence or reassessment" to="/student/grow" />
        </div>

        <section className="panel stack" style={gap(10)}>
          <h2>Verification progress</h2>
          <p className="small muted">
            Counts come from stored records: {counts.claimed} claimed, {counts.submitted} with some evidence,{" "}
            {counts.verified} verified, {counts.review} under review, {counts.action} needing more evidence or
            reassessment.
          </p>
          <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
            <Button asChild size="sm" variant="outline">
              <Link to="/student/verified">View verification explanations</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/student/practical">Practical tasks</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/student/projects">Projects</Link>
            </Button>
          </div>
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Completed assessments</h2>
          {assessments.length === 0 ? (
            <Empty title="No graded assessment records yet" action={<Button asChild><Link to="/student/assessments">Take an assessment</Link></Button>} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Assessment</th>
                  <th>Skill</th>
                  <th>Result</th>
                  <th>Score</th>
                  <th>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {assessments.map((e) => (
                  <tr key={e.id ?? e.ref_id}>
                    <td data-label="Assessment">{e.title}</td>
                    <td data-label="Skill">{e.skill ?? "—"}</td>
                    <td data-label="Result">
                      <State tone={e.outcome === "passed" ? "teal" : e.outcome === "insufficient" ? "plain" : "line"}>
                        {outcomeText(e.outcome)}
                      </State>
                    </td>
                    <td data-label="Score">{e.score != null ? `${e.score}%` : "—"}</td>
                    <td data-label="Submitted">{date(e.submitted_at ?? e.evaluated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Practical task submissions</h2>
          {data.practical.length === 0 ? (
            <Empty title="No practical submissions yet" action={<Button asChild><Link to="/student/practical">Open practical tasks</Link></Button>} />
          ) : (
            <div className="list">
              {data.practical.map((p) => (
                <div key={p.submission_id} className="list-item">
                  <div>
                    <strong>{p.task_title}</strong>
                    <p className="small muted">
                      {p.skill} · submitted {dateTime(p.submitted_at)}
                      {p.evaluated_at ? ` · evaluated ${dateTime(p.evaluated_at)}` : ""}
                      {p.evaluation_method ? ` · ${p.evaluation_method}` : ""}
                    </p>
                    {p.feedback && <p>{p.feedback}</p>}
                  </div>
                  <State tone={p.outcome === "passed" ? "teal" : p.outcome ? "line" : "plain"}>
                    {p.outcome ? `${outcomeText(p.outcome)}${p.score != null ? ` · ${p.score}%` : ""}` : p.status}
                  </State>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Project submissions and reviews</h2>
          {data.projects.length === 0 ? (
            <Empty title="No projects submitted yet" action={<Button asChild><Link to="/student/projects/new">Add a project</Link></Button>} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Type</th>
                  <th>Skills</th>
                  <th>Review decision</th>
                  <th>Reviewer feedback</th>
                </tr>
              </thead>
              <tbody>
                {data.projects.map((p) => (
                  <tr key={p.project_id}>
                    <td data-label="Project">
                      <Link className="table-title" to={`/student/projects/${p.project_id}`}>{p.title}</Link>
                      <span className="muted small">
                        {p.status === "submitted" ? `Submitted ${date(p.submitted_at)}` : "Draft"}
                      </span>
                    </td>
                    <td data-label="Type">{projectTypeLabels[p.project_type ?? "other"] ?? p.project_type}</td>
                    <td data-label="Skills">{p.skills?.map((s) => s.name).join(", ") || "—"}</td>
                    <td data-label="Review decision">
                      {p.latest_review ? (
                        <State tone={p.latest_review.decision === "verified" ? "teal" : "line"}>
                          {outcomeText(p.latest_review.decision)} {p.latest_review.demonstrated_level ? `· L${p.latest_review.demonstrated_level}` : ""}
                        </State>
                      ) : (
                        <State tone="plain">Not reviewed</State>
                      )}
                    </td>
                    <td data-label="Reviewer feedback">{p.latest_review?.feedback ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Verification decisions and history</h2>
          {data.history.length === 0 ? (
            <p className="muted">No verification decisions yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Skill</th>
                  <th>Status</th>
                  <th>Level</th>
                  <th>Method</th>
                  <th>Explanation</th>
                </tr>
              </thead>
              <tbody>
                {data.history.map((h) => (
                  <tr key={h.id}>
                    <td data-label="Date">{dateTime(h.created_at)}</td>
                    <td data-label="Skill">{h.name}</td>
                    <td data-label="Status">{h.status.replaceAll("_", " ")}</td>
                    <td data-label="Level">{levelText(h.level)}</td>
                    <td data-label="Method">{h.method ?? "—"}</td>
                    <td data-label="Explanation">{h.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>Evidence records</h2>
          {data.evidence.length === 0 ? (
            <p className="muted">No evidence records yet. Assessments, practical tasks and project reviews appear here.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Skill</th>
                  <th>Type</th>
                  <th>Title</th>
                  <th>Outcome</th>
                  <th>Feedback</th>
                </tr>
              </thead>
              <tbody>
                {data.evidence.map((e) => (
                  <tr key={e.id}>
                    <td data-label="Date">{date(e.evaluated_at ?? e.submitted_at ?? e.created_at)}</td>
                    <td data-label="Skill">{e.skill}</td>
                    <td data-label="Type">{evidenceTypeText(e.evidence_type)}</td>
                    <td data-label="Title">{e.title}</td>
                    <td data-label="Outcome">{outcomeText(e.outcome)}</td>
                    <td data-label="Feedback">{e.feedback ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <p className="small muted">
          Your private evidence is shown only to you. An employer sees it after you apply to their job, and only
          for that application.
        </p>
      </div>
    </>
  )
}
