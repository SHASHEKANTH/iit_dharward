import { test } from "node:test"
import assert from "node:assert/strict"
import { locationLabel, materialKindLabel, materialStatus, pageList } from "../src/lib/materials.ts"

const task = (status, extra = {}) => ({ status, stage: null, progress: 0, error: null, ...extra })
const extraction = (ocr = []) => ({ pages_total: 5, pages_read: 5 - ocr.length, pages_needing_ocr: ocr, needs_review: false, ocr_available: false })

test("queued and running materials show Uploaded and Processing and keep polling", () => {
  assert.equal(materialStatus(null, null).label, "Uploaded")
  assert.equal(materialStatus(task("queued"), null).active, true)
  const retrying = materialStatus(task("queued", { stage: "retrying", error: "A database call failed" }), null)
  assert.match(retrying.detail, /Will try again: A database call failed/)
  const running = materialStatus(task("processing", { progress: 60 }), null)
  assert.equal(running.label, "Processing")
  assert.equal(running.detail, "60% done")
})

test("failed processing gives the reason and a retry", () => {
  const s = materialStatus(task("failed", { error: "No text could be read: the file is empty." }), null)
  assert.equal(s.label, "Failed")
  assert.equal(s.canRetry, true)
  assert.match(s.detail, /file is empty/)
  assert.equal(s.active, false)
})

test("scanned pages that weren't read are never shown as completed", () => {
  const s = materialStatus(task("completed"), extraction([2, 3, 4]))
  assert.equal(s.key, "needs_ocr")
  assert.equal(s.label, "Needs OCR")
  assert.match(s.detail, /3 pages \(2–4\) are scanned/)
  assert.match(materialStatus(task("completed"), extraction([4])).detail, /^Page 4 is scanned/)
  assert.equal(materialStatus(task("completed"), extraction()).label, "Completed")
})

test("page lists and source locations read naturally", () => {
  assert.equal(pageList([9, 1, 2, 3, 7, 10]), "1–3, 7, 9–10")
  assert.equal(locationLabel({ page: 4 }), "Page 4")
  assert.equal(locationLabel({ page: 2 }, true), "Slide 2")
  assert.equal(locationLabel({ page: null, line_start: 1, line_end: 120 }), "Lines 1–120")
  assert.equal(materialKindLabel("previous_paper"), "Previous exam paper")
})
