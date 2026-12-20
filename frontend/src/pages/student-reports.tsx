import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { downloadPdf, levelText, statusText, summaryCounts, useLiveJobs, usePortfolio } from "@/lib/evidence"
import { Empty, gap, Notice, PageHead, SelectField, State } from "@/ui"

export function StudentReports() {
  const [job, setJob] = useState("")
  const portfolio = usePortfolio(job)
  const jobs = useLiveJobs()
  const download = useMutation({
    mutationFn: () =>
      downloadPdf(
        "/reports/student?pdf=true" + (job ? "&job_id=" + job : ""),
        "HI-Skill-student-evidence-report.pdf",
        "Could not build the report.",
      ),
  })
  if (portfolio.isLoading) return <Notice>Loading your records…</Notice>
  if (portfolio.error) return <Notice tone="error">{portfolio.error.message}</Notice>
  const data = portfolio.data!
  const counts = summaryCounts(data)
  const readiness = data.readiness
  return (
    <>
      <PageHead
        title="My reports"
        intro="Download a skill development report built from your real HI Skill records. Nothing is filled in for you."
      />
      <div className="stack" style={gap(20)}>
        <section className="panel stack" style={gap(12)}>
          <h2>Student skill development report</h2>
          <p>
            {counts.claimed} claimed skill(s), {counts.verified} verified, {data.practical.length} practical
            submission(s), {data.projects.filter((p) => p.latest_review).length} reviewed project(s) and{" "}
            {data.recommendations.length} recommendation(s).
          </p>
          <SelectField
            label="Include a job readiness check"
            optional
            value={job}
            onChange={(e) => setJob(e.target.value)}
            options={[
              ["", "No job"],
              ...(jobs.data ?? []).map((j) => [j.id, j.title] as [string, string]),
            ]}
          />
          {readiness && (
            <p className="small">
              <State tone={readiness.job_ready ? "teal" : "line"}>{readiness.job_ready ? "Job requirements met" : "Not job-ready yet"}</State>{" "}
              {readiness.met} of {readiness.required} required skills met for {readiness.title}.
            </p>
          )}
          {download.error && <Notice tone="error">{download.error.message}</Notice>}
          <div className="row">
            <Button disabled={download.isPending} onClick={() => download.mutate()}>
              Download student PDF report
            </Button>
          </div>
          <p className="small muted">
            The PDF includes claimed vs verified skills, evidence explanations, assessment and practical results,
            project reviews, skill gaps, recommendations and improvement history. Default PDF fonts have limited
            support for Hindi and Kannada text; the same records are shown in the app.
          </p>
        </section>

        <section className="panel stack" style={gap(10)}>
          <h2>What the report contains</h2>
          {data.verified.length === 0 ? (
            <Empty title="No verification decisions yet">Complete an assessment or practical task first to get a useful report.</Empty>
          ) : (
            <ul>
              {data.verified.map((v) => (
                <li key={v.decision_id ?? v.skill_id}>
                  <strong>{v.name}</strong> · {statusText(v.status)} {v.level ? `· ${levelText(v.level)}` : ""} — {v.explanation}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
