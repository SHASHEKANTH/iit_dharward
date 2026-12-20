import assert from "node:assert/strict"
import { test } from "node:test"
import { checkJob, checkLogo, jobActions, jobState, verificationGaps } from "../src/lib/jobs.ts"

const on = "2026-12-20"
const job = (over = {}) => ({ status: "draft", paused_at: null, published_at: null, closes_at: null, ...over })

test("job states follow status, pause and closing date", () => {
  assert.equal(jobState(job(), on), "draft")
  assert.equal(jobState(job({ status: "confirmed" }), on), "live")
  assert.equal(jobState(job({ status: "confirmed", paused_at: "2026-12-19T10:00:00Z" }), on), "paused")
  assert.equal(jobState(job({ status: "confirmed", closes_at: "2026-12-19" }), on), "expired")
  assert.equal(jobState(job({ status: "confirmed", closes_at: "2026-12-20" }), on), "live")
  assert.equal(jobState(job({ status: "closed" }), on), "closed")
  assert.equal(jobState(job({ status: "imported_unverified" }), on), "draft")
})

test("actions match what the database allows", () => {
  const verified = { canPublish: true, applicants: 0 }
  assert.deepEqual(jobActions(job(), verified, on), ["edit", "publish", "duplicate", "delete"])
  assert.deepEqual(jobActions(job(), { canPublish: false, applicants: 0 }, on), ["edit", "duplicate", "delete"])
  // A draft that was once published, or has applicants, is closed instead of deleted
  assert.ok(!jobActions(job({ published_at: "2026-12-01T00:00:00Z" }), verified, on).includes("delete"))
  assert.ok(!jobActions(job(), { canPublish: true, applicants: 1 }, on).includes("delete"))
  assert.deepEqual(jobActions(job({ status: "confirmed" }), verified, on), ["edit", "pause", "close", "duplicate"])
  assert.deepEqual(jobActions(job({ status: "confirmed", paused_at: "x" }), verified, on), ["edit", "resume", "close", "duplicate"])
  assert.deepEqual(jobActions(job({ status: "closed" }), verified, on), ["edit", "reopen", "duplicate"])
  assert.deepEqual(jobActions(job({ status: "closed" }), { canPublish: false, applicants: 0 }, on), ["edit", "duplicate"])
})

const form = {
  title: " Junior data analyst ", description: "Build weekly reports in SQL and Python.", location: "Hubballi",
  work_mode: "hybrid", experience: "", salary_min: "3,00,000", salary_max: "450000", closes_at: "",
}

test("job form is cleaned and checked like the database", () => {
  const ok = checkJob(form, on)
  assert.deepEqual(ok.errors, {})
  assert.deepEqual(ok.values, {
    title: "Junior data analyst", description: "Build weekly reports in SQL and Python.", location: "Hubballi",
    experience: "Fresher", work_mode: "hybrid", salary_min: 300000, salary_max: 450000, closes_at: null,
  })
  const bad = checkJob({ ...form, title: "ab", description: "short", location: "", work_mode: "office",
    salary_min: "lots", salary_max: "100", closes_at: "2026-12-19" }, on)
  assert.equal(bad.values, undefined)
  assert.deepEqual(Object.keys(bad.errors).sort(), ["closes_at", "description", "location", "salary_min", "title", "work_mode"])
  assert.match(checkJob({ ...form, salary_min: "500000", salary_max: "400000" }, on).errors.salary_max, /below the minimum/)
  assert.equal(checkJob({ ...form, closes_at: on }, on).values.closes_at, on)
})

test("verification needs a complete profile; logos are small images", () => {
  assert.deepEqual(verificationGaps({ description: " ", location: null, website: "https://x.example" }), ["a description", "a location"])
  assert.deepEqual(verificationGaps({ description: "We hire", location: "Dharwad", website: "https://x.example" }), [])
  assert.equal(checkLogo({ type: "image/png", size: 1000 }), "")
  assert.match(checkLogo({ type: "image/svg+xml", size: 1000 }), /PNG, JPG or WebP/)
  assert.match(checkLogo({ type: "image/jpeg", size: 2 * 1024 * 1024 }), /under 1 MB/)
})
