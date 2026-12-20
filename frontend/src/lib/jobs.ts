/**
 * Job lifecycle rules for employers. The database enforces the same rules
 * (migration 21); these give clear messages before a request is sent and
 * decide which actions a job offers.
 */

export type JobRow = {
  status: string
  paused_at: string | null
  published_at: string | null
  closes_at: string | null
}

export type JobState = "draft" | "live" | "paused" | "expired" | "closed"

export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function jobState(job: JobRow, on = today()): JobState {
  if (job.status === "closed") return "closed"
  if (job.status !== "confirmed") return "draft"
  if (job.closes_at && job.closes_at < on) return "expired"
  return job.paused_at ? "paused" : "live"
}

export const jobStateLabel: Record<JobState, string> = {
  draft: "Draft",
  live: "Live",
  paused: "Paused",
  expired: "Closing date passed",
  closed: "Closed",
}

export const jobStateHint: Record<JobState, string> = {
  draft: "Only your company can see it.",
  live: "Students can find it and apply.",
  paused: "Hidden from the job board and not taking applications. Applicants can still see it.",
  expired: "Hidden from the job board. Set a later closing date to open it again.",
  closed: "Not taking applications. Applicants keep their record.",
}

export type JobAction = "edit" | "publish" | "pause" | "resume" | "close" | "reopen" | "duplicate" | "delete"

/** Which actions a job offers; `canPublish` is whether the company is verified. */
export function jobActions(
  job: JobRow,
  { canPublish, applicants }: { canPublish: boolean; applicants: number },
  on = today(),
): JobAction[] {
  const state = jobState(job, on)
  const actions: JobAction[] = ["edit"]
  if (state === "draft" && canPublish) actions.push("publish")
  if (state === "live") actions.push("pause")
  if (state === "paused") actions.push("resume")
  if (state === "live" || state === "paused" || state === "expired") actions.push("close")
  if (state === "closed" && canPublish) actions.push("reopen")
  actions.push("duplicate")
  if (state === "draft" && !job.published_at && applicants === 0) actions.push("delete")
  return actions
}

export type JobForm = {
  title: string
  description: string
  location: string
  work_mode: string
  experience: string
  salary_min: string
  salary_max: string
  closes_at: string
}

export type JobValues = {
  title: string
  description: string
  location: string
  work_mode: "on_site" | "hybrid" | "remote"
  experience: string
  salary_min: number | null
  salary_max: number | null
  closes_at: string | null
}

const modes = ["on_site", "hybrid", "remote"] as const

function amount(value: string) {
  const clean = value.replace(/[,\s₹]/g, "")
  if (!clean) return null
  return /^\d{1,9}$/.test(clean) ? Number(clean) : NaN
}

/** Returns field errors, or the cleaned values ready to save. */
export function checkJob(form: JobForm, on = today()): { errors: Partial<Record<keyof JobForm, string>>; values?: JobValues } {
  const errors: Partial<Record<keyof JobForm, string>> = {}
  const title = form.title.trim()
  const description = form.description.trim()
  const location = form.location.trim()
  const experience = form.experience.trim() || "Fresher"
  if (title.length < 3 || title.length > 120) errors.title = "Use 3 to 120 characters."
  if (description.length < 20) errors.description = "Describe the role in at least 20 characters."
  else if (description.length > 6000) errors.description = "Keep the description under 6,000 characters."
  if (location.length < 2 || location.length > 120) errors.location = "Enter where the job is based."
  if (!modes.includes(form.work_mode as (typeof modes)[number])) errors.work_mode = "Choose how the job is worked."
  if (experience.length > 60) errors.experience = "Keep this under 60 characters."
  const min = amount(form.salary_min)
  const max = amount(form.salary_max)
  if (Number.isNaN(min)) errors.salary_min = "Enter a whole number of rupees a year."
  if (Number.isNaN(max)) errors.salary_max = "Enter a whole number of rupees a year."
  if (min !== null && max !== null && !Number.isNaN(min) && !Number.isNaN(max) && max < min)
    errors.salary_max = "The maximum can't be below the minimum."
  const closes = form.closes_at.trim() || null
  if (closes && !/^\d{4}-\d{2}-\d{2}$/.test(closes)) errors.closes_at = "Choose a date."
  else if (closes && closes < on) errors.closes_at = "Choose today or a later date."
  if (Object.keys(errors).length) return { errors }
  return {
    errors,
    values: {
      title, description, location, experience,
      work_mode: form.work_mode as JobValues["work_mode"],
      salary_min: min, salary_max: max, closes_at: closes,
    },
  }
}

/** What a company still needs before it can ask HI Skill for a check. */
export function verificationGaps(company: { description: string | null; location: string | null; website: string | null }) {
  const gaps: string[] = []
  if (!company.description?.trim()) gaps.push("a description")
  if (!company.location?.trim()) gaps.push("a location")
  if (!company.website?.trim()) gaps.push("a website")
  return gaps
}

export const logoTypes: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }

export function checkLogo(file: { type: string; size: number }) {
  if (!logoTypes[file.type]) return "Use a PNG, JPG or WebP image."
  if (file.size > 1024 * 1024) return "Use an image under 1 MB."
  return ""
}
