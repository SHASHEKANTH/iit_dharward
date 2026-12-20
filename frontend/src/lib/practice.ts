/* Practice tests built from a student's own study materials: options, form
   checks and status. No imports, so Node's test runner can load this file. */

export const questionTypeOptions: [string, string][] = [
  ["mcq_single", "Multiple choice"],
  ["true_false", "True or false"],
]

export const difficultyOptions: [string, string][] = [
  ["mixed", "Mixed"],
  ["easy", "Easy"],
  ["medium", "Medium"],
  ["hard", "Hard"],
]

export const languageOptions: [string, string][] = [
  ["en", "English"],
  ["kn", "Kannada (questions need review)"],
  ["hi", "Hindi (questions need review)"],
]

export type TestForm = {
  title: string
  materialIds: string[]
  skillIds: string[]
  questionTypes: string[]
  count: string
  minutes: string
  marks: string
}

/** The first problem with the builder form, or null when it can be saved. */
export function checkTestForm(f: TestForm): string | null {
  if (!f.title.trim()) return "Give the test a title."
  if (f.materialIds.length === 0) return "Choose at least one study material."
  if (f.materialIds.length > 10) return "Choose up to 10 study materials."
  if (f.skillIds.length === 0) return "Choose at least one skill the questions are for."
  if (f.skillIds.length > 10) return "Choose up to 10 skills."
  if (f.questionTypes.length === 0) return "Choose at least one question type."
  const count = Number(f.count)
  if (!Number.isInteger(count) || count < 1 || count > 50) return "Ask for between 1 and 50 questions."
  const minutes = Number(f.minutes)
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 300) return "Set a time limit between 1 and 300 minutes."
  const marks = Number(f.marks)
  if (!Number.isFinite(marks) || marks < 0.5 || marks > 20 || Math.round(marks * 2) !== marks * 2)
    return "Marks per question must be between 0.5 and 20, in steps of 0.5."
  return null
}

export type GenerationTask = { status: string; stage: string | null; progress: number; error: string | null }

export type TestStatus = {
  key: "waiting" | "writing" | "ready" | "failed" | "cancelled"
  label: string
  tone: "teal" | "line" | "plain"
  detail: string | null
  canRetry: boolean
  active: boolean
}

/** Where a test's questions are. "Ready" only once questions were saved. */
export function testStatus(task: GenerationTask | null, generated: number, requested: number): TestStatus {
  const base = { detail: null, canRetry: false, active: false }
  if (generated > 0)
    return {
      ...base,
      key: "ready",
      label: "Ready",
      tone: "teal",
      detail: generated < requested ? `${generated} of ${requested} questions passed the source checks.` : null,
    }
  if (!task || task.status === "queued") {
    const waitingForAi = task?.stage === "waiting_for_ai" || (task?.error ?? "").startsWith("Waiting for the AI")
    return {
      ...base,
      key: "waiting",
      label: "Waiting",
      tone: "line",
      detail: waitingForAi
        ? task!.error
        : "Questions are written when the worker and the local AI model are running.",
      active: true,
    }
  }
  if (task.status === "processing")
    return {
      ...base,
      key: "writing",
      label: "Writing questions",
      tone: "line",
      detail: task.progress ? `${task.progress}% done` : null,
      active: true,
    }
  if (task.status === "failed")
    return { ...base, key: "failed", label: "Failed", tone: "plain", detail: task.error, canRetry: true }
  return { ...base, key: "cancelled", label: "Cancelled", tone: "plain" }
}

/** "4 of 5 (80%)". Never a level: practice tests don't set assessed levels. */
export function scoreLabel(score: number | null, max: number | null): string {
  if (score == null || !max) return "Not marked"
  const s = Math.round(score * 10) / 10
  return `${s} of ${max} (${Math.round((score / max) * 100)}%)`
}
