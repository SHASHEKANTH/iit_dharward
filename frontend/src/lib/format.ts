import type { Enums } from "./database.types"

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
})
const dateTimeFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
})
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })

export const date = (value: string | null | undefined) => (value ? dateFormat.format(new Date(value)) : "")
export const dateTime = (value: string | null | undefined) =>
  value ? dateTimeFormat.format(new Date(value)) + " IST" : ""

export function salary(min: number | null, max: number | null) {
  if (min == null && max == null) return null
  if (min != null && max != null) return `${rupees.format(min)} – ${rupees.format(max)} a year`
  return `${min != null ? "From " + rupees.format(min) : "Up to " + rupees.format(max!)} a year`
}

export function bytes(value: number) {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

export const workMode: Record<Enums<"work_mode">, string> = {
  on_site: "On-site",
  hybrid: "Hybrid",
  remote: "Remote",
}

export const stageLabel: Record<Enums<"application_stage">, string> = {
  applied: "Applied",
  under_review: "Under review",
  shortlisted: "Shortlisted",
  interview: "Interview",
  not_selected: "Not selected",
  withdrawn: "Withdrawn",
}

export const jobStatusLabel: Record<Enums<"job_status">, string> = {
  draft: "Draft",
  imported_unverified: "Imported, unverified",
  confirmed: "Published",
  closed: "Closed",
  expired: "Expired",
}

export const levelLabel: Record<number, string> = {
  1: "Beginner",
  2: "Working",
  3: "Strong",
  4: "Advanced",
}
export const levelHint: Record<number, string> = {
  1: "Can follow a guided example with help",
  2: "Can complete a normal task alone, with some errors",
  3: "Handles new variations, explains choices, fixes own mistakes",
  4: "Designs solutions, teaches others, handles hard cases",
}

export const languages: Record<string, string> = {
  en: "English",
  hi: "हिन्दी (Hindi)",
  kn: "ಕನ್ನಡ (Kannada)",
  te: "తెలుగు (Telugu)",
  mr: "मराठी (Marathi)",
  ta: "தமிழ் (Tamil)",
  ml: "മലയാളം (Malayalam)",
  bn: "বাংলা (Bengali)",
  other: "Another language",
}
