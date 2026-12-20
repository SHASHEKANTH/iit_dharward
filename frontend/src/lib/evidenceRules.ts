import type { Portfolio, RubricCriterion } from "./evidence"

export const levelLabels: Record<number, string> = {
  1: "Not assessed",
  2: "Evidence submitted",
  3: "Beginner",
  4: "Developing",
  5: "Intermediate",
  6: "Advanced",
  7: "Expert",
}

export const skillScale = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
  level: n,
  label: levelLabels[n],
  hint:
    n === 1
      ? "No evidence assessed yet."
      : n === 2
        ? "Evidence submitted or waiting for review."
        : n === 3
          ? "Explains core ideas and completes guided tasks."
          : n === 4
            ? "Completes normal tasks alone."
            : n === 5
              ? "Handles new variations and fixes own mistakes."
              : n === 6
                ? "Designs solutions and handles hard cases."
                : "Rigorous reviewed project, advanced practical task and assessment.",
}))

export type DecisionStatus =
  | "not_assessed"
  | "evidence_submitted"
  | "under_review"
  | "partially_demonstrated"
  | "verified"
  | "further_evidence_required"
  | "rejected"
  | "needs_reassessment"

export const statusLabels: Record<DecisionStatus, string> = {
  not_assessed: "Not assessed",
  evidence_submitted: "Evidence submitted",
  under_review: "Under review",
  partially_demonstrated: "Partially demonstrated",
  verified: "Verified",
  further_evidence_required: "Further evidence required",
  rejected: "Rejected",
  needs_reassessment: "Needs reassessment",
}

export function statusTone(status: string | null | undefined): "teal" | "line" | "plain" {
  if (status === "verified") return "teal"
  if (status === "under_review" || status === "evidence_submitted" || status === "partially_demonstrated") return "line"
  return "plain"
}

export function statusText(status: string | null | undefined): string {
  if (!status) return "Not assessed"
  return statusLabels[status as DecisionStatus] ?? status.replaceAll("_", " ")
}

export function levelText(level: number | null | undefined): string {
  if (level == null) return "—"
  return `${level} · ${levelLabels[level] ?? "Unknown"}`
}

export function claimedLevelText(level: number | null | undefined): string {
  if (!level) return "—"
  const map: Record<number, string> = { 1: "Beginner", 2: "Working", 3: "Strong", 4: "Advanced" }
  return `${level} · ${map[level] ?? level}`
}

export const evidenceTypeLabels: Record<string, string> = {
  knowledge_assessment: "Knowledge assessment",
  practical_task: "Practical task",
  project: "Project review",
  project_review: "Project review",
  material_practice: "Material practice",
  combined: "Combined evidence",
  goal_gap: "Skill gap",
}

export function evidenceTypeText(type: string | null | undefined): string {
  if (!type) return "—"
  return evidenceTypeLabels[type] ?? type.replaceAll("_", " ")
}

export const outcomeLabels: Record<string, string> = {
  passed: "Passed",
  partially_passed: "Partially passed",
  not_passed: "Not passed",
  needs_more_evidence: "Needs more evidence",
  insufficient: "Insufficient evidence",
  submitted: "Submitted",
}

export function outcomeText(outcome: string | null | undefined): string {
  if (!outcome) return "Not evaluated"
  return outcomeLabels[outcome] ?? outcome.replaceAll("_", " ")
}

export const projectTypeLabels: Record<string, string> = {
  website: "Website",
  mobile_app: "Mobile application",
  machine_learning: "Machine learning project",
  data_analysis: "Data analysis project",
  hardware: "Hardware project",
  research: "Research project",
  software: "Software application",
  other: "Other",
}

export const taskTypeLabels: Record<string, string> = {
  programming: "Programming",
  sql: "SQL",
  frontend: "Frontend",
  data_analysis: "Data analysis",
  written: "Structured writing",
  presentation: "Presentation",
  research: "Research",
  other: "Other",
}

export const taskTypeHints: Record<string, string> = {
  programming: "Write or fix code. Code is not run on the HI Skill server; a reviewer checks it against the rubric.",
  sql: "Write queries and explain the result.",
  frontend: "Build or fix a page or component and share the code or a link.",
  data_analysis: "Clean data, analyse it and report findings.",
  written: "Structured writing task with a clear brief.",
  presentation: "Slides and speaker notes explaining technical work.",
  research: "Investigate a question and present sources and findings.",
  other: "A practical task with an explicit rubric.",
}

/** Checks the admin practical-task form the same way the database does. */
export type PracticalTaskInput = {
  title: string
  description: string
  skill_id: string
  task_type: string
  requirements: string
  expected_outcome: string
  constraints: string
  time_limit_minutes: string
  rubric: string
  required_evidence: string
  scoring_criteria: string
  target_level: string
  pass_percent: string
  status: "draft" | "published" | "retired"
}

export const emptyPracticalTask: PracticalTaskInput = {
  title: "",
  description: "",
  skill_id: "",
  task_type: "written",
  requirements: "",
  expected_outcome: "",
  constraints: "",
  time_limit_minutes: "",
  rubric: "",
  required_evidence: "",
  scoring_criteria: "",
  target_level: "4",
  pass_percent: "60",
  status: "draft",
}

export function rubricFromText(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^[\s\-*\d.)]+/, "").trim())
    .filter(Boolean)
}

export function checkPracticalTask(input: PracticalTaskInput) {
  const errors: Record<string, string> = {}
  const title = input.title.trim()
  const description = input.description.trim()
  const requirements = input.requirements.trim()
  const expected = input.expected_outcome.trim()
  const evidence = input.required_evidence.trim()
  const criteria = rubricFromText(input.rubric)
  const minutes = input.time_limit_minutes.trim() ? Number(input.time_limit_minutes) : null
  const target = Number(input.target_level)
  const pass = Number(input.pass_percent)
  if (title.length < 3 || title.length > 140) errors.title = "Use a title of 3 to 140 characters."
  if (description.length < 20) errors.description = "Describe the task in at least 20 characters."
  if (!input.skill_id) errors.skill_id = "Choose the skill this task assesses."
  if (!input.task_type) errors.task_type = "Choose a task type."
  if (requirements.length < 10) errors.requirements = "List the requirements in at least 10 characters."
  if (expected.length < 5) errors.expected_outcome = "Say what a good submission looks like."
  if ((input.constraints ?? "").trim().length > 2000) errors.constraints = "Keep constraints under 2000 characters."
  if (minutes != null && (!Number.isFinite(minutes) || minutes < 5 || minutes > 600)) {
    errors.time_limit_minutes = "Use 5 to 600 minutes, or leave empty."
  }
  if (criteria.length < 1 || criteria.length > 12) errors.rubric = "Write 1 to 12 rubric criteria, one per line."
  if (criteria.some((c) => c.length > 240)) errors.rubric = "Keep each criterion under 240 characters."
  if (evidence.length < 3) errors.required_evidence = "Say what the student must submit."
  if (!Number.isFinite(target) || target < 3 || target > 6) errors.target_level = "Target level must be 3 to 6."
  if (!Number.isFinite(pass) || pass < 1 || pass > 100) errors.pass_percent = "Pass percent must be 1 to 100."
  if (Object.keys(errors).length) return { errors }
  return {
    errors,
    values: {
      title,
      description,
      skill_id: input.skill_id,
      task_type: input.task_type,
      requirements,
      expected_outcome: expected,
      constraints: input.constraints.trim() || null,
      time_limit_minutes: minutes,
      rubric: criteria.map((criterion) => ({ criterion })),
      required_evidence: evidence,
      scoring_criteria: input.scoring_criteria.trim() || null,
      target_level: target,
      pass_percent: pass,
      status: input.status,
    },
  }
}

/** Scores a rubric result the same way the backend does (0-10 points per criterion). */
export function rubricScore(criteria: RubricCriterion[]): number {
  if (!criteria.length) return 0
  const points = criteria.reduce((sum, c) => sum + Math.max(0, Math.min(10, Number(c.points) || 0)), 0)
  return Math.round((points * 100) / (10 * criteria.length) * 10) / 10
}

export function summaryCounts(portfolio: Portfolio | undefined) {
  if (!portfolio) return { claimed: 0, verified: 0, submitted: 0, review: 0, action: 0 }
  const verified = portfolio.verified.filter((v) => v.status === "verified").length
  const review = portfolio.verified.filter((v) => v.status === "under_review" || v.status === "evidence_submitted").length
  const action = portfolio.verified.filter(
    (v) => v.status === "further_evidence_required" || v.status === "partially_demonstrated" || v.status === "needs_reassessment",
  ).length
  const submitted = portfolio.verified.filter((v) => v.status !== "not_assessed").length
  return { claimed: portfolio.claimed.length, verified, submitted, review, action }
}
