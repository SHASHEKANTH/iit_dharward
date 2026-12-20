/* Study materials: labels and processing status. No imports, so Node's test
   runner can load this file directly. */

export const materialKinds: [string, string][] = [
  ["notes", "Notes"],
  ["previous_paper", "Previous exam paper"],
  ["textbook", "Textbook or chapter"],
  ["slides", "Lecture slides"],
  ["assignment", "Assignment"],
  ["syllabus", "Syllabus"],
  ["other", "Other"],
]

export const materialKindLabel = (kind: string) => materialKinds.find(([k]) => k === kind)?.[1] ?? "Other"

export const materialFileRule = {
  bucket: "study-materials",
  maxBytes: 25 * 1024 * 1024,
  extensions: ["pdf", "docx", "pptx", "txt", "md"],
  describe: "PDF, Word (.docx), PowerPoint (.pptx), text or Markdown, up to 25 MB",
}

export type MaterialTask = {
  status: string
  stage: string | null
  progress: number
  error: string | null
}

export type MaterialExtraction = {
  pages_total: number
  pages_read: number
  pages_needing_ocr: number[]
  needs_review: boolean
  ocr_available: boolean
}

export type MaterialStatus = {
  key: "uploaded" | "processing" | "completed" | "needs_ocr" | "failed" | "cancelled"
  label: string
  tone: "teal" | "line" | "plain"
  detail: string | null
  canRetry: boolean
  active: boolean
}

/** Where a material is in processing. A completed material with scanned pages
    that couldn't be read is "Needs OCR", never "Completed". */
export function materialStatus(task: MaterialTask | null, extraction: MaterialExtraction | null): MaterialStatus {
  const base = { detail: null, canRetry: false, active: false }
  if (!task || task.status === "queued") {
    const retrying = task?.stage === "retrying" && task.error
    return {
      ...base,
      key: "uploaded",
      label: "Uploaded",
      tone: "line",
      detail: retrying ? `Will try again: ${task.error}` : "Waiting to be read. This starts when the worker is running.",
      active: true,
    }
  }
  if (task.status === "processing") {
    return { ...base, key: "processing", label: "Processing", tone: "line", detail: `${task.progress}% done`, active: true }
  }
  if (task.status === "failed") {
    return {
      ...base,
      key: "failed",
      label: "Failed",
      tone: "plain",
      detail: task.error ?? "Processing failed without a reason.",
      canRetry: true,
    }
  }
  if (task.status === "cancelled") return { ...base, key: "cancelled", label: "Cancelled", tone: "plain" }
  const ocr = extraction?.pages_needing_ocr ?? []
  if (ocr.length) {
    const pages = ocr.length === 1 ? `Page ${ocr[0]} is` : `${ocr.length} pages (${pageList(ocr)}) are`
    return {
      ...base,
      key: "needs_ocr",
      label: "Needs OCR",
      tone: "plain",
      detail: `${pages} scanned and weren't read: text recognition (OCR) isn't installed on the server.`,
    }
  }
  return { ...base, key: "completed", label: "Completed", tone: "teal" }
}

/** "1–3, 7, 9–10" */
export function pageList(pages: number[]) {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  const out: string[] = []
  for (let i = 0; i < sorted.length; i++) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    out.push(j > i ? `${sorted[i]}–${sorted[j]}` : `${sorted[i]}`)
    i = j
  }
  return out.join(", ")
}

/** Where a passage or question came from, for a source reference. */
export function locationLabel(r: { page: number | null; line_start?: number | null; line_end?: number | null }, slides = false) {
  if (r.page) return `${slides ? "Slide" : "Page"} ${r.page}`
  if (r.line_start) return `Lines ${r.line_start}–${r.line_end ?? r.line_start}`
  return "Whole file"
}
