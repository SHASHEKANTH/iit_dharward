import { useEffect, type ReactNode } from "react"
import { Link } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FileText, GitCommitHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { explain, supabase } from "@/lib/supabase"
import { dateTime, levelLabel } from "@/lib/format"
import type { Json } from "@/lib/database.types"
import { Empty, LoadError, Loading, Notice, State } from "@/ui"

export const analysisText: Record<string, string> = {
  not_requested: "Not analysed",
  queued: "Waiting for analysis",
  running: "Being analysed",
  done: "Analysed",
  failed: "Analysis failed",
}

const aspectText: Record<string, string> = {
  skill: "Skills",
  technology: "Technologies",
  architecture: "Architecture",
  implementation: "Implementation",
  code_quality: "Code quality",
  complexity: "Complexity",
  problem_solving: "Problem solving",
  missing_evidence: "Missing evidence",
  inconsistency: "Inconsistencies",
}
const aspectOrder = Object.keys(aspectText)

const kindText: Record<string, string> = {
  observation: "Seen in your work",
  gap: "Not shown yet",
  contradiction: "Doesn't match",
}

type SourceRef = { chunk_id: string; path?: string; where?: string; quote?: string }
type Skipped = { path: string; reason: string }
type AIStatus = { available: boolean; reason: string; model: string; ocr_available: boolean }

function asList<T>(value: Json | null | undefined): T[] {
  return Array.isArray(value) ? (value as unknown as T[]) : []
}

/** Project analysis_status values that mean work is still to happen. */
const active = (status: string | undefined) => status === "queued" || status === "running"
const taskActive = (status: string) => status === "queued" || status === "processing"

/** Task status, what was read, and what the AI found for one project. */
function useAnalysis(projectId: string, analysisStatus: string) {
  return useQuery({
    queryKey: ["analysis", projectId],
    refetchInterval: (q) => (active(q.state.data?.status ?? analysisStatus) ? 5000 : false),
    queryFn: async () => {
      const [tasks, extraction, analysis, findings] = await Promise.all([
        supabase
          .from("ai_tasks")
          .select("id, type, status, stage, progress, error, run_after, updated_at, ai_task_events(id, at, message)")
          .eq("subject_id", projectId)
          .in("type", ["evidence_extract", "project_analysis"])
          .order("created_at", { ascending: false }),
        supabase.from("project_extractions").select("*").eq("project_id", projectId).maybeSingle(),
        supabase.from("project_analyses").select("*").eq("project_id", projectId).maybeSingle(),
        supabase
          .from("evidence_findings")
          .select("*, skills(name)")
          .eq("project_id", projectId)
          .order("created_at"),
      ])
      for (const r of [tasks, extraction, analysis, findings]) if (r.error) throw new Error(explain(r.error))
      const list = tasks.data ?? []
      const current = list.find((t) => taskActive(t.status)) ?? list[0]
      const events = list
        .flatMap((t) => t.ai_task_events)
        .filter((e) => e.message)
        .sort((a, b) => b.at.localeCompare(a.at))
      return {
        // undefined once nothing is pending: the project's own analysis_status is then current.
        status:
          current && taskActive(current.status) ? (current.status === "processing" ? "running" : "queued") : undefined,
        task: current,
        events,
        extraction: extraction.data,
        analysis: analysis.data,
        findings: findings.data ?? [],
      }
    },
  })
}

function useAIStatus() {
  return useQuery({
    queryKey: ["ai-status"],
    staleTime: 60_000,
    retry: false,
    queryFn: () => api<AIStatus>("/ai/status"),
  })
}

/** Right-column panel: where the analysis is, and a way to ask for it. */
export function AnalysisPanel({ projectId, status, draft }: { projectId: string; status: string; draft: boolean }) {
  const qc = useQueryClient()
  const q = useAnalysis(projectId, status)
  const ai = useAIStatus()
  const liveStatus = q.data?.status ?? status

  // When the worker finishes, refresh the project, skills and dashboard.
  useEffect(() => {
    if (!q.data) return
    if (!active(q.data.status) && active(status)) {
      qc.invalidateQueries({ queryKey: ["project", projectId] })
      qc.invalidateQueries({ queryKey: ["evidence"] })
      qc.invalidateQueries({ queryKey: ["student-summary"] })
    }
  }, [q.data, status, projectId, qc])

  const request = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("request_project_analysis", { p_project: projectId })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["analysis", projectId] })
      qc.invalidateQueries({ queryKey: ["project", projectId] })
    },
  })

  const task = q.data?.task
  const waitingForAI = task?.stage === "waiting_for_ai"
  const canRequest = !draft && (status === "not_requested" || status === "failed")

  return (
    <section className="panel" aria-live="polite">
      <div className="panel-head">
        <h2>Analysis</h2>
      </div>
      <p>
        <State tone={liveStatus === "done" ? "teal" : "plain"}>{analysisText[liveStatus] ?? liveStatus}</State>
      </p>
      {draft ? (
        <p className="small muted" style={{ marginTop: 10 }}>
          Analysis starts when you submit. It reads your files and linked repository, then a local AI model reviews
          them. It never sees your name, college or other personal details.
        </p>
      ) : q.isLoading ? (
        <Loading rows={2} />
      ) : q.error ? (
        <LoadError error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          {active(liveStatus) && task && (
            <div className="analysis-progress">
              <div
                className="meter"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={task.progress}
                aria-label="Analysis progress"
              >
                <span style={{ width: `${Math.max(task.progress, 4)}%` }} />
              </div>
              <p className="small muted">
                {task.type === "evidence_extract" ? "Step 1 of 2: reading your evidence" : "Step 2 of 2: AI review"}
              </p>
            </div>
          )}
          {waitingForAI && (
            <Notice title="Waiting for the AI service">
              <p>
                Your evidence has been read. The AI review will start automatically when the local AI service is running
                on this server. Nothing is guessed in the meantime.
              </p>
            </Notice>
          )}
          {liveStatus === "failed" && task?.error && (
            <Notice tone="error" title="The analysis didn't finish">
              <p>{task.error}</p>
            </Notice>
          )}
          {!active(liveStatus) && (ai.isError || (ai.data && !ai.data.available)) && liveStatus !== "done" && (
            <p className="small muted" style={{ marginTop: 10 }}>
              AI analysis temporarily unavailable.
            </p>
          )}
          {request.error && (
            <Notice tone="error" title="Analysis wasn't requested">
              <p>{request.error.message}</p>
            </Notice>
          )}
          {canRequest && (
            <Button className="mt-3" variant="outline" disabled={request.isPending} onClick={() => request.mutate()}>
              {request.isPending ? "Requesting…" : status === "failed" ? "Request analysis again" : "Request analysis"}
            </Button>
          )}
          {q.data && q.data.events.length > 0 && (
            <ol className="timeline" style={{ marginTop: 16 }}>
              {q.data.events.slice(0, 6).map((e) => (
                <li key={e.id}>
                  <span className="small">{e.message}</span>
                  <p className="muted small">{dateTime(e.at)}</p>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  )
}

type Finding = NonNullable<ReturnType<typeof useAnalysis>["data"]>["findings"][number]

function FindingItem({ f, showSkill = true, from }: { f: Finding; showSkill?: boolean; from?: ReactNode }) {
  const refs = asList<SourceRef>(f.source_refs)
  return (
    <li className="finding" data-kind={f.kind}>
      {from}
      <div className="finding-head">
        <State tone={f.kind === "observation" ? "teal" : "line"}>{kindText[f.kind] ?? f.kind}</State>
        {showSkill && f.skills?.name && <span className="small strong">{f.skills.name}</span>}
        {f.suggested_level != null && f.suggested_level > 0 && (
          <span className="small">Suggested level: {levelLabel[f.suggested_level]}</span>
        )}
      </div>
      <p className="finding-statement">{f.statement}</p>
      <p className="small muted">{f.explanation}</p>
      {refs.length > 0 && (
        <ul className="finding-sources">
          {refs.map((r, i) => (
            <li key={`${r.chunk_id}-${i}`}>
              <FileText size={14} aria-hidden />
              <span>
                <span className="mono">{r.path}</span>
                {r.where && <span className="muted">, {r.where}</span>}
                {r.quote && <q className="mono">{r.quote}</q>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="small muted finding-meta">
        Provisional AI finding · {f.confidence} confidence
        {f.confidence_reason ? `: ${f.confidence_reason}` : ""}
      </p>
      {f.limitation && <p className="small muted">Limitation: {f.limitation}</p>}
    </li>
  )
}

/** Full-width section: what was read and what the AI found. */
export function AnalysisResults({ projectId, status }: { projectId: string; status: string }) {
  const q = useAnalysis(projectId, status)
  if (q.isLoading) return null
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />
  const { extraction, analysis, findings } = q.data!
  if (!extraction && !analysis) return null
  const skipped = asList<Skipped>(extraction?.skipped)
  const groups = aspectOrder
    .map((aspect) => ({ aspect, items: findings.filter((f) => f.aspect === aspect) }))
    .filter((g) => g.items.length > 0)

  return (
    <section className="panel analysis-results" style={{ marginTop: 20 }}>
      <div className="panel-head">
        <h2>What the analysis found</h2>
        <p>
          Every finding below is a provisional AI finding with the exact passages it relies on. It can be wrong, and it
          isn't an assessment.
        </p>
      </div>

      {extraction && (
        <div className="read-summary">
          <p>
            Read <strong>{extraction.files_read}</strong> source{extraction.files_read === 1 ? "" : "s"} into{" "}
            <strong>{extraction.chunks}</strong> passage{extraction.chunks === 1 ? "" : "s"} on {dateTime(extraction.extracted_at)}.
          </p>
          {extraction.repository_url && extraction.commit_sha && (
            <p className="small">
              <GitCommitHorizontal size={14} aria-hidden /> Repository read at commit{" "}
              <a className="text-link mono" href={`${extraction.repository_url}/tree/${extraction.commit_sha}`} target="_blank" rel="noreferrer">
                {extraction.commit_sha.slice(0, 7)}
              </a>
            </p>
          )}
          {skipped.length > 0 && (
            <details className="skipped">
              <summary className="small">
                {skipped.length} item{skipped.length === 1 ? " was" : "s were"} not read
              </summary>
              <ul className="small">
                {skipped.map((s, i) => (
                  <li key={i}>
                    <span className="mono">{s.path}</span>: {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {!analysis ? (
        <p className="small muted">The AI review hasn't run yet, so there are no findings.</p>
      ) : (
        <>
          <p className="analysis-summary">{analysis.summary}</p>
          {groups.length === 0 ? (
            <Empty title="No findings">The model found nothing it could support with a passage.</Empty>
          ) : (
            groups.map((g) => (
              <div key={g.aspect} className="finding-group">
                <h3>{aspectText[g.aspect]}</h3>
                <ul className="findings">
                  {g.items.map((f) => (
                    <FindingItem key={f.id} f={f} />
                  ))}
                </ul>
              </div>
            ))
          )}
          {analysis.limitations.length > 0 && (
            <div className="finding-group">
              <h3>Limits of this analysis</h3>
              <ul className="small muted plain-list">
                {analysis.limitations.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** Skill page: findings about one skill across all the student's projects. */
export function SkillFindings({ skillId }: { skillId: string }) {
  const q = useQuery({
    queryKey: ["skill-findings", skillId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("evidence_findings")
        .select("*, skills(name), projects(id, title, version)")
        .eq("skill_id", skillId)
        .order("created_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return data
    },
  })
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Analysis of your evidence</h2>
      </div>
      {q.isLoading ? (
        <Loading rows={2} />
      ) : q.error ? (
        <LoadError error={q.error} retry={() => q.refetch()} />
      ) : q.data!.length === 0 ? (
        <Empty title="No findings for this skill yet">
          Link this skill to a project and submit it. The project is read automatically and a local AI model reviews it;
          until then no level is suggested.
        </Empty>
      ) : (
        <ul className="findings">
          {q.data!.map((f) => (
            <FindingItem
              key={f.id}
              f={f}
              showSkill={false}
              from={
                f.projects && (
                  <p className="small finding-from">
                    From{" "}
                    <Link className="text-link" to={`/student/projects/${f.projects.id}`}>
                      {f.projects.title}, version {f.projects.version}
                    </Link>
                  </p>
                )
              }
            />
          ))}
        </ul>
      )}
    </section>
  )
}
