import { useState } from "react"
import { Link } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { date } from "@/lib/format"
import {
  callRpc,
  levelText,
  statusText,
  statusTone,
  useLiveJobs,
  usePortfolio,
  type Recommendation,
} from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State } from "@/ui"

export function StudentSkillGap() {
  const [job, setJob] = useState("")
  const portfolio = usePortfolio(job)
  const jobs = useLiveJobs()
  if (portfolio.isLoading) return <Loading rows={4} />
  if (portfolio.error) return <LoadError error={portfolio.error} retry={() => portfolio.refetch()} />
  const data = portfolio.data!
  const readiness = data.readiness
  return (
    <>
      <PageHead
        title="Skill gap analysis"
        intro="Compare demonstrated skills with the goal skills and real job requirements. Unassessed skills count as insufficient evidence, not as ready."
        actions={
          <Button asChild variant="outline">
            <Link to="/student/learn">What to learn next</Link>
          </Button>
        }
      />
      <div className="stack" style={gap(20)}>
        <section className="panel stack" style={gap(12)}>
          <h2>Career readiness</h2>
          {jobs.error ? (
            <LoadError error={jobs.error} retry={() => jobs.refetch()} />
          ) : (
            <SelectField
              label="Compare with a live job"
              value={job}
              onChange={(e) => setJob(e.target.value)}
              options={[
                ["", "Choose a job"],
                ...(jobs.data ?? []).map((j) => [j.id, `${j.title}${j.companies?.name ? " · " + j.companies.name : ""}`] as [string, string]),
              ]}
            />
          )}
          {!job && (
            <p className="muted small">Choose a live job to see required skills, demonstrated skills and missing evidence.</p>
          )}
          {job && readiness && (
            <>
              <Notice tone={readiness.job_ready ? "success" : "info"} title={readiness.job_ready ? "Job requirements met" : "Not job-ready yet"}>
                <p>
                  {readiness.met} of {readiness.required} required skills met. {readiness.unassessed} required skills
                  have insufficient evidence. {readiness.note}
                </p>
              </Notice>
              <table className="table">
                <thead>
                  <tr>
                    <th>Required skill</th>
                    <th>Priority</th>
                    <th>Required level</th>
                    <th>Demonstrated</th>
                    <th>Status</th>
                    <th>Next action</th>
                  </tr>
                </thead>
                <tbody>
                  {readiness.requirements.map((r) => (
                    <tr key={r.skill_id ?? r.name}>
                      <td data-label="Required skill">
                        <strong>{r.name}</strong>
                      </td>
                      <td data-label="Priority">{r.requirement === "required" ? "Required" : "Preferred"}</td>
                      <td data-label="Required level">{levelText(r.required_level)}</td>
                      <td data-label="Demonstrated">{r.actual_level == null ? "Insufficient evidence" : levelText(r.actual_level)}</td>
                      <td data-label="Status">
                        <State tone={r.status === "met" ? "teal" : r.status === "below_required" ? "line" : "plain"}>
                          {r.status === "met" ? "Met" : r.status === "below_required" ? "Below required" : "Insufficient evidence"}
                        </State>
                      </td>
                      <td data-label="Next action">{r.next_action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>

        <section className="panel stack" style={{ ...gap(12) }}>
          <div className="spread">
            <h2>Goal skills</h2>
            <Button asChild variant="outline" size="sm">
              <Link to="/student/profile">Edit goal skills</Link>
            </Button>
          </div>
          {data.goal_skills.length === 0 ? (
            <Empty title="No goal skills chosen yet" action={<Button asChild><Link to="/student/profile">Choose goal skills</Link></Button>}>
              Pick up to 15 skills you want to develop. Recommendations use them.
            </Empty>
          ) : (
            <div className="list">
              {data.goal_skills.map((g) => {
                const decision = data.verified.find((v) => v.skill_id === g.skill_id)
                return (
                  <div key={g.skill_id} className="list-item">
                    <div>
                      <strong>{g.name}</strong>
                      <p className="small muted">{g.assessment_criteria ?? "Use assessments, practical tasks and projects to build evidence."}</p>
                    </div>
                    <State tone={statusTone(decision?.status)}>
                      {decision ? `${statusText(decision.status)}${decision.level ? " · " + levelText(decision.level) : ""}` : "Not assessed"}
                    </State>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

export function StudentLearnNext() {
  const portfolio = usePortfolio()
  const qc = useQueryClient()
  const [filter, setFilter] = useState<"open" | "done" | "all">("open")
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["evidence-portfolio"] })
    qc.invalidateQueries({ queryKey: ["evidence"] })
  }
  const refresh = useMutation({
    mutationFn: () => callRpc<void>("refresh_my_recommendations"),
    onSuccess: invalidate,
  })
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      callRpc<void>("set_recommendation_status", { p_id: id, p_status: status }),
    onSuccess: invalidate,
  })
  if (portfolio.isLoading) return <Loading rows={4} />
  if (portfolio.error) return <LoadError error={portfolio.error} retry={() => portfolio.refetch()} />
  const all = portfolio.data!.recommendations
  const shown = all.filter((r) =>
    filter === "all" ? true : filter === "done" ? r.status === "completed" || r.status === "dismissed" : r.status === "active" || r.status === "in_progress",
  )
  return (
    <>
      <PageHead
        title="What to learn next"
        intro="Recommendations come from your missed topics, goal skills and recorded evidence. Each one points to a topic, material, task and reassessment."
        actions={
          <Button disabled={refresh.isPending} onClick={() => refresh.mutate()}>
            <RefreshCw size={16} aria-hidden /> Refresh from my results
          </Button>
        }
      />
      <div className="stack" style={gap(16)}>
        {(refresh.error || setStatus.error) && <Notice tone="error">{(refresh.error ?? setStatus.error)?.message}</Notice>}
        {refresh.isSuccess && <Notice tone="success">Recommendations refreshed from your stored results.</Notice>}
        <div className="row" role="group" aria-label="Filter recommendations" style={{ ...gap(8), flexWrap: "wrap" }}>
          {([["open", "Open"], ["done", "Completed or dismissed"], ["all", "All"]] as const).map(([value, label]) => (
            <Button key={value} size="sm" variant={filter === value ? "default" : "outline"} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label}
            </Button>
          ))}
        </div>
        {shown.length === 0 ? (
          <section className="panel">
            <Empty title="No recommendations here yet" action={<Button asChild variant="outline"><Link to="/student/assessments">Take an assessment</Link></Button>}>
              Finish a graded assessment or choose goal skills, then refresh.
            </Empty>
          </section>
        ) : (
          shown.map((r) => <RecommendationCard key={r.id} r={r} onStatus={(status) => setStatus.mutate({ id: r.id, status })} pending={setStatus.isPending} />)
        )}
      </div>
    </>
  )
}

function RecommendationCard({
  r,
  onStatus,
  pending,
}: {
  r: Recommendation
  onStatus: (status: "in_progress" | "completed" | "dismissed" | "active") => void
  pending: boolean
}) {
  return (
    <article className="panel stack" style={gap(10)}>
      <div className="spread">
        <div>
          <h3>{r.skill} · {r.recommended_topic}</h3>
          <p className="small muted">Created {date(r.created_at)}{r.completed_at ? ` · completed ${date(r.completed_at)}` : ""}</p>
        </div>
        <State tone={r.status === "completed" ? "teal" : r.status === "dismissed" ? "plain" : "line"}>
          {r.status.replaceAll("_", " ")}
        </State>
      </div>
      <p><strong>Observed:</strong> {r.weakness}</p>
      <p><strong>Why it matters:</strong> {r.why_it_matters}</p>
      <p><strong>Expected outcome:</strong> {r.expected_outcome}</p>
      <p><strong>Suggested reassessment:</strong> {r.suggested_reassessment}</p>
      <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
        <Button asChild size="sm" variant="outline">
          <Link to="/student/materials">Learning material{r.material_title ? `: ${r.material_title}` : ""}</Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to="/student/practical">Practical task{r.practical_task_title ? `: ${r.practical_task_title}` : ""}</Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to="/student/practice">Practice tests and reassessment</Link>
        </Button>
      </div>
      <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
        {r.status === "active" && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => onStatus("in_progress")}>
            Start working on it
          </Button>
        )}
        {r.status !== "completed" && r.status !== "dismissed" && (
          <Button size="sm" disabled={pending} onClick={() => onStatus("completed")}>
            Mark completed
          </Button>
        )}
        {r.status !== "dismissed" && r.status !== "completed" && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => onStatus("dismissed")}>
            Dismiss
          </Button>
        )}
        {(r.status === "completed" || r.status === "dismissed") && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => onStatus("active")}>
            Reopen
          </Button>
        )}
      </div>
    </article>
  )
}
