/* Requirement rules for the skill profile. No imports, so Node tests can load it. */

/**
 * Where one required skill stands for the student, using only stored results.
 * - assessed: a graded assessment set a level (0-4).
 * - insufficient: evidence was analysed but couldn't establish a level.
 * - evidence: reviewed project evidence suggests a level, but no graded result yet.
 * - claimed: the student says they have it; nothing checked yet.
 * - not_assessed: not claimed and not assessed.
 * Only "assessed" counts as demonstrated against the required level.
 */
export type RequirementState = "assessed" | "evidence" | "insufficient" | "claimed" | "not_assessed"

export type RequirementInput = {
  required: number
  claimed: number | null
  evidence: number | null
  assessed: number | null
  labels: string[]
}

export function requirementState(r: RequirementInput): RequirementState {
  if (r.assessed != null) return "assessed"
  if (r.evidence != null) return "evidence"
  if (r.labels.includes("insufficient_evidence")) return "insufficient"
  if (r.claimed != null) return "claimed"
  return "not_assessed"
}

/** Met, below or unknown. Unknown whenever there is no graded result. */
export function requirementOutcome(r: RequirementInput): "met" | "below" | "unknown" {
  if (r.assessed == null) return "unknown"
  return r.assessed >= r.required ? "met" : "below"
}

export const stateLabel: Record<RequirementState, string> = {
  assessed: "Assessed",
  evidence: "Evidence-supported",
  insufficient: "Insufficient evidence",
  claimed: "Claimed",
  not_assessed: "Not assessed",
}

/** The next useful step for one required skill. Plain rules, no scoring. */
export function nextAction(r: RequirementInput, hasAssessment: boolean): string {
  const outcome = requirementOutcome(r)
  if (outcome === "met") return "Requirement met. Keep it up with practice."
  if (outcome === "below")
    return hasAssessment
      ? `Practise, then retake the assessment to reach level ${r.required}.`
      : `Practise to reach level ${r.required}. No graded assessment is open for this skill yet.`
  if (r.claimed == null) return hasAssessment ? "Add it to your skills, then take the assessment." : "Add it to your skills."
  return hasAssessment ? "Take the assessment to measure your level." : "No graded assessment is open for this skill yet."
}
