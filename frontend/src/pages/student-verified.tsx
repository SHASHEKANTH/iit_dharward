import { useState, type FormEvent } from "react"
import { Link } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { date, dateTime } from "@/lib/format"
import {
  callRpc,
  evidenceTypeText,
  levelText,
  skillScale,
  statusText,
  statusTone,
  usePortfolio,
  type VerificationItem,
} from "@/lib/evidence"
import { Empty, gap, LoadError, Loading, Notice, PageHead, State, Submit, TextArea } from "@/ui"

export function StudentVerified() {
  const portfolio = usePortfolio()
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["evidence-portfolio"] })
    qc.invalidateQueries({ queryKey: ["evidence"] })
    qc.invalidateQueries({ queryKey: ["student-summary"] })
  }
  const recompute = useMutation({
    mutationFn: (skillId: string) => callRpc<void>("recompute_my_skill", { p_skill: skillId }),
    onSuccess: invalidate,
  })

  if (portfolio.isLoading) return <Loading rows={4} />
  if (portfolio.error) return <LoadError error={portfolio.error} retry={() => portfolio.refetch()} />
  const data = portfolio.data!
  const verified = data.verified.filter((v) => v.status === "verified")
  const others = data.verified.filter((v) => v.status !== "verified")

  return (
    <>
      <PageHead
        title="Verified skills"
        intro="Only evidence produces a verified skill. A claim stays self-declared until assessments, practical tasks or reviewed projects support it."
        actions={
          <Button asChild variant="outline">
            <Link to="/student/skills">Claimed skills</Link>
          </Button>
        }
      />
      <div className="stack" style={gap(20)}>
        <section className="panel stack" style={gap(10)}>
          <h2>How verification works</h2>
          <p className="small muted">
            HI Skill uses explicit rubric rules, not an average. A single knowledge exam can support up to
            Developing. Intermediate and above need more than one evidence type. Expert needs a reviewed
            project at level 7, a passed practical task at level 6 and a knowledge assessment at level 6.
          </p>
          <div className="chips">
            {skillScale.map((s) => (
              <span key={s.level} title={s.hint}>
                <State tone={s.level >= 3 && s.level <= 6 ? "teal" : "line"}>
                  {s.level} · {s.label}
                </State>
              </span>
            ))}
          </div>
        </section>

        <section className="stack" style={gap(14)}>
          <h2>Verified ({verified.length})</h2>
          {verified.length === 0 ? (
            <section className="panel">
              <Empty
                title="No verified skills yet"
                action={
                  <Button asChild>
                    <Link to="/student/practical">Try a practical task</Link>
                  </Button>
                }
              >
                Complete a graded assessment, pass a practical task or get a project reviewed. Then check back here.
              </Empty>
            </section>
          ) : (
            verified.map((item) => (
              <VerificationCard
                key={item.decision_id ?? item.skill_id}
                item={item}
                onRecompute={() => recompute.mutate(item.skill_id)}
                recomputing={recompute.isPending}
                onChanged={invalidate}
              />
            ))
          )}
        </section>

        <section className="stack" style={gap(14)}>
          <h2>Awaiting review or more evidence ({others.filter((v) => v.status !== "not_assessed").length})</h2>
          {others.filter((v) => v.status !== "not_assessed").length === 0 ? (
            <section className="panel">
              <p className="muted">Nothing is waiting for review.</p>
            </section>
          ) : (
            others
              .filter((v) => v.status !== "not_assessed")
              .map((item) => (
                <VerificationCard
                  key={item.decision_id ?? item.skill_id}
                  item={item}
                  onRecompute={() => recompute.mutate(item.skill_id)}
                  recomputing={recompute.isPending}
                  onChanged={invalidate}
                />
              ))
          )}
        </section>
        {recompute.error && <Notice tone="error">{recompute.error.message}</Notice>}
      </div>
    </>
  )
}

function VerificationCard({
  item,
  onRecompute,
  recomputing,
  onChanged,
}: {
  item: VerificationItem
  onRecompute: () => void
  recomputing: boolean
  onChanged: () => void
}) {
  const [appealOpen, setAppealOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const history = usePortfolio().data?.evidence.filter((e) => e.skill_id === item.skill_id) ?? []
  const appeal = useMutation({
    mutationFn: () =>
      callRpc<string>("submit_verification_appeal", {
        p_decision: item.decision_id,
        p_reason: reason.trim(),
      }),
    onSuccess: () => {
      setAppealOpen(false)
      setReason("")
      setError(null)
      onChanged()
    },
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    if (reason.trim().length < 10) {
      setError("Explain your appeal in at least 10 characters.")
      return
    }
    setError(null)
    appeal.mutate()
  }
  return (
    <article className="panel stack" style={gap(12)}>
      <div className="spread">
        <div>
          <h3>
            {item.name}{" "}
            {item.level != null && <span className="muted">· {levelText(item.level)}</span>}
          </h3>
          <p className="small muted">
            {item.category ?? "Skill"} · Latest decision {date(item.created_at)}
          </p>
        </div>
        <State tone={statusTone(item.status)}>{statusText(item.status)}</State>
      </div>
      <p>{item.explanation}</p>
      <dl className="facts">
        <dt>Evidence type</dt>
        <dd>{evidenceTypeText(item.evidence_type)}</dd>
        <dt>Evaluation method</dt>
        <dd>{item.method ?? "—"} · rubric {item.rubric_version ?? "v1"}</dd>
        {item.assessment_criteria && (
          <>
            <dt>Assessment criteria</dt>
            <dd>{item.assessment_criteria}</dd>
          </>
        )}
      </dl>
      {(item.criteria_met?.length ?? 0) > 0 && (
        <div>
          <strong className="small">Criteria achieved</strong>
          <ul>
            {item.criteria_met!.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {(item.criteria_missed?.length ?? 0) > 0 && (
        <div>
          <strong className="small">Criteria not yet achieved</strong>
          <ul>
            {item.criteria_missed!.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {item.limitations && (
        <Notice title="Evidence limitations">
          <p>{item.limitations}</p>
        </Notice>
      )}
      {item.rubric && Object.keys(item.rubric).length > 0 && (
        <details>
          <summary>Proficiency rubric for {item.name}</summary>
          <ol>
            {[3, 4, 5, 6, 7].map((n) => (
              <li key={n}>
                <strong>{levelText(n)}:</strong> {item.rubric?.[String(n)] ?? "—"}
              </li>
            ))}
          </ol>
        </details>
      )}
      {(item.related?.length ?? 0) > 0 && (
        <p className="small muted">Related skills: {item.related!.join(", ")}</p>
      )}
      {history.length > 0 && (
        <details open>
          <summary>Evidence history ({history.length})</summary>
          <ul>
            {history.map((h) => (
              <li key={h.id ?? h.title + String(h.created_at)}>
                <strong>{h.title}</strong> · {evidenceTypeText(h.evidence_type)} · {statusText(h.outcome)} (
                {h.outcome})
                {h.score != null && ` · score ${h.score}`}
                <span className="muted small"> · {dateTime(h.evaluated_at ?? h.submitted_at)}</span>
                {h.feedback && <p className="small">{h.feedback}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
        <Button variant="outline" size="sm" disabled={recomputing} onClick={onRecompute}>
          Recompute decision
        </Button>
        {item.decision_id && (
          <Button variant="ghost" size="sm" onClick={() => setAppealOpen(!appealOpen)}>
            {appealOpen ? "Close appeal" : "Appeal this decision"}
          </Button>
        )}
        <Button asChild variant="ghost" size="sm">
          <Link to="/student/grow">What to learn next</Link>
        </Button>
      </div>
      {item.appeal && (
        <Notice tone={item.appeal.status === "accepted" ? "success" : "info"} title={`Appeal: ${item.appeal.status}`}>
          <p>{item.appeal.resolution ?? "Your appeal is being checked by a reviewer."}</p>
        </Notice>
      )}
      {appealOpen && (
        <form className="form" onSubmit={submit}>
          <TextArea
            label="Why should this decision be reviewed?"
            rows={3}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="Point to evidence or a criterion you think was judged incorrectly."
          />
          {(error || appeal.error) && <Notice tone="error">{error ?? appeal.error?.message}</Notice>}
          <div className="row">
            <Submit pending={appeal.isPending}>Submit appeal</Submit>
            <Button type="button" variant="ghost" onClick={() => setAppealOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </article>
  )
}
