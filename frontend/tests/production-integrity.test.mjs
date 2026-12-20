// Run after npm run build. Inspect the actual deployable bundle.
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"

const assets = new URL("../dist/assets/", import.meta.url)
const scripts = readdirSync(assets).filter(name => name.endsWith(".js"))
const bundle = scripts.map(name => readFileSync(new URL(name, assets), "utf8")).join("\n")

test("production excludes the local recruiter demo and public specimen", () => {
  assert.ok(scripts.length > 0)
  for (const marker of ["Example record", "Local demo", "VITE_RECRUITER_DEMO", "Keeps customers who have no orders", "recruiter-demo.mjs"]) {
    assert.ok(!bundle.includes(marker), "Production includes " + marker)
  }
})

test("production includes assessment endpoints and honest empty and unavailable states", () => {
  for (const marker of ["/assessments/report", "student_assessment_catalog", "save_answer", "submit_attempt",
    "No assessment data available yet.", "AI analysis temporarily unavailable.", "Insufficient evidence"]) {
    assert.ok(bundle.includes(marker), "Production missing " + marker)
  }
})
