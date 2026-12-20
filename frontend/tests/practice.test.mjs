import { test } from "node:test"
import assert from "node:assert/strict"
import { checkTestForm, scoreLabel, testStatus } from "../src/lib/practice.ts"

const form = {
  title: "DBMS revision",
  materialIds: ["m1"],
  skillIds: ["s1"],
  questionTypes: ["mcq_single"],
  count: "10",
  minutes: "15",
  marks: "1",
}

test("a complete form can be saved", () => {
  assert.equal(checkTestForm(form), null)
  assert.equal(checkTestForm({ ...form, marks: "2.5" }), null)
})

test("each missing or out-of-range field gives a clear message", () => {
  assert.match(checkTestForm({ ...form, title: "  " }), /title/)
  assert.match(checkTestForm({ ...form, materialIds: [] }), /study material/)
  assert.match(checkTestForm({ ...form, skillIds: [] }), /skill/)
  assert.match(checkTestForm({ ...form, questionTypes: [] }), /question type/)
  assert.match(checkTestForm({ ...form, count: "0" }), /1 and 50/)
  assert.match(checkTestForm({ ...form, count: "51" }), /1 and 50/)
  assert.match(checkTestForm({ ...form, minutes: "" }), /time limit/)
  assert.match(checkTestForm({ ...form, marks: "0.3" }), /0.5/)
  assert.match(checkTestForm({ ...form, marks: "1.25" }), /steps of 0.5/)
})

test("a test is ready only once questions were saved", () => {
  assert.equal(testStatus(null, 0, 10).key, "waiting")
  assert.equal(testStatus({ status: "processing", stage: "writing_questions", progress: 40, error: null }, 0, 10).detail, "40% done")
  const ready = testStatus({ status: "completed", stage: "done", progress: 100, error: null }, 8, 10)
  assert.equal(ready.key, "ready")
  assert.match(ready.detail, /8 of 10/)
  assert.equal(testStatus({ status: "completed", stage: "done", progress: 100, error: null }, 10, 10).detail, null)
})

test("waiting for the AI and failures say why", () => {
  const wait = testStatus({ status: "queued", stage: "waiting_for_ai", progress: 0, error: "Waiting for the AI service: Ollama isn't running." }, 0, 5)
  assert.equal(wait.key, "waiting")
  assert.match(wait.detail, /Ollama/)
  assert.ok(wait.active)
  const failed = testStatus({ status: "failed", stage: "failed", progress: 0, error: "Checks failed" }, 0, 5)
  assert.equal(failed.label, "Failed")
  assert.ok(failed.canRetry && !failed.active)
})

test("scores are counts and a percentage, never a level", () => {
  assert.equal(scoreLabel(2, 4), "2 of 4 (50%)")
  assert.equal(scoreLabel(null, 4), "Not marked")
})
