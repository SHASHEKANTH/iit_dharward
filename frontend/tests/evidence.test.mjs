import test from "node:test"
import assert from "node:assert/strict"
import {
  checkPracticalTask,
  claimedLevelText,
  emptyPracticalTask,
  evidenceTypeText,
  levelText,
  outcomeText,
  rubricFromText,
  rubricScore,
  statusText,
  statusTone,
  summaryCounts,
} from "../src/lib/evidenceRules.ts"

const valid = {
  ...emptyPracticalTask,
  title: "Clean and summarise a sales table",
  description: "Clean the given CSV and report monthly totals with a short note.",
  skill_id: "s1",
  task_type: "data_analysis",
  requirements: "Use the provided data and show each step.",
  expected_outcome: "A clean table and a clear summary.",
  rubric: "1. Data is cleaned\n2. Totals are correct\n- 3. Findings are explained",
  required_evidence: "Report text or notebook",
  target_level: "5",
  pass_percent: "60",
}

test("rubric text accepts one criterion per line with numbers and bullets", () => {
  assert.deepEqual(rubricFromText("1. First point\n\n- Second point\n* Third point\n2) Fourth"), [
    "First point",
    "Second point",
    "Third point",
    "Fourth",
  ])
})

test("practical task form accepts a complete task and normalises values", () => {
  const ok = checkPracticalTask({ ...valid, title: "  Clean a sales table  ", time_limit_minutes: "" })
  assert.deepEqual(ok.errors, {})
  assert.equal(ok.values.title, "Clean a sales table")
  assert.equal(ok.values.time_limit_minutes, null)
  assert.equal(ok.values.constraints, null)
  assert.equal(ok.values.target_level, 5)
  assert.deepEqual(ok.values.rubric, [
    { criterion: "Data is cleaned" },
    { criterion: "Totals are correct" },
    { criterion: "Findings are explained" },
  ])
  const timed = checkPracticalTask({ ...valid, time_limit_minutes: "45", constraints: " No internet " })
  assert.equal(timed.values.time_limit_minutes, 45)
  assert.equal(timed.values.constraints, "No internet")
})

test("practical task form rejects missing fields and out-of-range values", () => {
  const bad = checkPracticalTask({
    ...emptyPracticalTask,
    title: "ab",
    description: "too short",
    rubric: Array(13).fill("criterion").join("\n"),
    target_level: "7",
    pass_percent: "0",
    time_limit_minutes: "2",
  })
  assert.equal(bad.values, undefined)
  for (const key of [
    "title",
    "description",
    "skill_id",
    "requirements",
    "expected_outcome",
    "rubric",
    "required_evidence",
    "target_level",
    "pass_percent",
    "time_limit_minutes",
  ]) {
    assert.ok(bad.errors[key], `expected an error for ${key}`)
  }
  assert.match(checkPracticalTask({ ...valid, rubric: "   \n " }).errors.rubric, /1 to 12/)
  assert.match(checkPracticalTask({ ...valid, rubric: Array(13).fill("criterion").join("\n") }).errors.rubric, /1 to 12/)
  assert.match(checkPracticalTask({ ...valid, pass_percent: "101" }).errors.pass_percent, /1 to 100/)
  assert.match(checkPracticalTask({ ...valid, target_level: "2" }).errors.target_level, /3 to 6/)
})

test("rubric scoring uses 0-10 points per criterion without averaging hidden weights", () => {
  const criterion = { criterion: "c", met: true, comment: "" }
  assert.equal(rubricScore([]), 0)
  assert.equal(rubricScore([{ ...criterion, points: 10 }, { ...criterion, points: 5 }]), 75)
  assert.equal(rubricScore([{ ...criterion, points: 4 }, { ...criterion, points: 8 }]), 60)
  assert.equal(rubricScore([{ ...criterion, points: 15 }, { ...criterion, points: -5 }]), 50)
  assert.equal(rubricScore([{ ...criterion, points: Number.NaN }]), 0)
})

test("verification labels use the seven-level scale and explicit status text", () => {
  assert.equal(levelText(1), "1 · Not assessed")
  assert.equal(levelText(5), "5 · Intermediate")
  assert.equal(levelText(7), "7 · Expert")
  assert.equal(levelText(null), "—")
  assert.equal(claimedLevelText(3), "3 · Strong")
  assert.equal(statusText("verified"), "Verified")
  assert.equal(statusText("further_evidence_required"), "Further evidence required")
  assert.equal(statusText(null), "Not assessed")
  assert.equal(statusTone("verified"), "teal")
  assert.equal(statusTone("under_review"), "line")
  assert.equal(statusTone("rejected"), "plain")
  assert.equal(evidenceTypeText("project_review"), "Project review")
  assert.equal(outcomeText("partially_passed"), "Partially passed")
  assert.equal(outcomeText("insufficient"), "Insufficient evidence")
})

test("summary counts keep claimed and verified skills separate", () => {
  const item = (status) => ({ skill_id: status, name: status, status, level: null, created_at: "" })
  const portfolio = {
    claimed: [{ skill_id: "a" }, { skill_id: "b" }],
    verified: [
      item("verified"),
      item("verified"),
      item("under_review"),
      item("evidence_submitted"),
      item("further_evidence_required"),
      item("needs_reassessment"),
      item("not_assessed"),
    ],
  }
  assert.deepEqual(summaryCounts(portfolio), {
    claimed: 2,
    verified: 2,
    submitted: 6,
    review: 2,
    action: 2,
  })
  assert.deepEqual(summaryCounts(undefined), { claimed: 0, verified: 0, submitted: 0, review: 0, action: 0 })
})
