import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { explain, supabase } from "@/lib/supabase"
import type { DecisionStatus } from "./evidenceRules"

export * from "./evidenceRules"

/**
 * Loose typed access for the evidence-verification tables and RPCs added on
 * this branch. The existing generated Database types stay untouched.
 */
type LooseResult = { data: any; error: any } // eslint-disable-line @typescript-eslint/no-explicit-any
type LooseQuery = PromiseLike<LooseResult> & {
  [key: string]: (...args: any[]) => LooseQuery // eslint-disable-line @typescript-eslint/no-explicit-any
}
type LooseClient = {
  from: (table: string) => LooseQuery
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<LooseResult>
}
export const edb = supabase as unknown as LooseClient

export async function callRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await edb.rpc(name, args)
  if (error) throw new Error(explain(error))
  return data as T
}

export function usePortfolio(jobId = "") {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["evidence-portfolio", session?.user.id, jobId],
    enabled: !!session,
    queryFn: () => callRpc<Portfolio>("student_evidence_portfolio", { p_job: jobId || null }),
  })
}

export function useLiveJobs() {
  return useQuery({
    queryKey: ["evidence-live-jobs"],
    queryFn: async () => {
      const { data, error } = await edb
        .from("jobs")
        .select("id,title,companies!inner(name,status,data_origin)")
        .eq("status", "confirmed")
        .is("paused_at", null)
        .eq("data_origin", "live")
        .eq("companies.status", "verified")
        .eq("companies.data_origin", "live")
        .or("closes_at.is.null,closes_at.gte.today")
        .order("title")
      if (error) throw new Error(explain(error))
      return (data ?? []) as { id: string; title: string; companies?: { name?: string } }[]
    },
  })
}

export async function downloadPdf(path: string, filename: string, fallback: string) {
  try {
    const blob = await api<Blob>(path)
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : fallback)
  }
}

export type RubricCriterion = { criterion: string; met: boolean; points: number; comment: string }

export type EvidenceRef = {
  type: string
  ref: string
  title?: string
  at?: string
  level?: number | null
  percent?: number | null
  outcome?: string | null
  decision?: string | null
}

export type VerificationItem = {
  decision_id?: string
  id?: string
  skill_id: string
  name: string
  category?: string
  status: DecisionStatus
  level: number | null
  evidence_type?: string | null
  title?: string | null
  explanation?: string
  criteria_met?: string[]
  criteria_missed?: string[]
  limitations?: string | null
  method?: string
  rubric_version?: string
  evidence_refs?: EvidenceRef[]
  evidence_history?: EvidenceRecord[]
  created_at: string
  rubric?: Record<string, string>
  assessment_criteria?: string | null
  related?: string[]
  appeal?: { id: string; status: string; resolution: string | null } | null
}

export type EvidenceRecord = {
  id?: string
  skill_id?: string
  skill?: string
  evidence_type: string
  ref_id?: string
  title: string
  method?: string
  rubric_version?: string | null
  outcome: string
  score?: number | null
  result?: Record<string, unknown>
  feedback?: string | null
  submitted_at?: string | null
  evaluated_at?: string | null
  created_at?: string
}

export type PracticalSubmission = {
  submission_id: string
  task_id: string
  task_title: string
  skill_id: string
  skill: string
  task_type?: string
  status: string
  outcome: string | null
  score: number | null
  rubric_result: RubricCriterion[]
  feedback: string | null
  strengths: string[]
  improvements: string[]
  evaluation_method: string | null
  submitted_at: string
  evaluated_at: string | null
  target_level?: number
  submission_url?: string | null
}

export type Recommendation = {
  id: string
  skill_id: string
  skill: string
  weakness: string
  why_it_matters: string
  recommended_topic: string
  material_id: string | null
  material_title: string | null
  practical_task_id: string | null
  practical_task_title: string | null
  expected_outcome: string
  suggested_reassessment: string
  status: "active" | "in_progress" | "completed" | "dismissed"
  created_at: string
  completed_at: string | null
}

export type ReadinessRequirement = {
  skill_id?: string
  name: string
  requirement: string
  required_level: number
  actual_level: number | null
  verification_status?: string | null
  status: "met" | "below_required" | "insufficient_evidence"
  next_action: string
  candidate_evidence?: string | null
}

export type Readiness = {
  job_id: string
  title: string
  requirements: ReadinessRequirement[]
  required: number
  met: number
  unassessed: number
  job_ready: boolean
  note: string
}

export type ClaimedItem = {
  skill_id: string
  name: string
  category?: string
  claimed_level: number
  years_experience?: number | null
  experience_note?: string | null
  claimed_at?: string
  label?: string
  decision?: { status: DecisionStatus; level: number | null; created_at: string } | null
}

export type ProjectReviewLite = {
  id?: string
  decision: string
  demonstrated_level?: number | null
  feedback?: string
  criteria_met?: string[]
  criteria_missed?: string[]
  method?: string
  rubric_version?: string
  created_at?: string
}

export type PortfolioProject = {
  project_id: string
  title: string
  project_type?: string
  status?: string
  submitted_at?: string | null
  skills?: { id: string; name: string }[]
  latest_review?: ProjectReviewLite | null
  review_count?: number
  analysis_status?: string
}

export type Portfolio = {
  claimed: ClaimedItem[]
  verified: VerificationItem[]
  history: (VerificationItem & { previous_decision_id?: string | null })[]
  evidence: EvidenceRecord[]
  practical: PracticalSubmission[]
  projects: PortfolioProject[]
  recommendations: Recommendation[]
  goal_skills: { skill_id: string; name: string; rubric?: Record<string, string>; assessment_criteria?: string | null }[]
  readiness?: Readiness | null
  student?: { display_name?: string }
  profile?: Record<string, unknown>
}
