import test from "node:test"
import assert from "node:assert/strict"
import { nextAction, requirementOutcome, requirementState } from "../src/lib/requirements.ts"

const base = { required: 3, claimed: null, evidence: null, assessed: null, labels: [] }

test("a claim alone is never treated as a demonstrated level", () => {
  const r = { ...base, claimed: 4, labels: ["claimed"] }
  assert.equal(requirementState(r), "claimed")
  assert.equal(requirementOutcome(r), "unknown")
})

test("project evidence is shown but doesn't meet a requirement", () => {
  const r = { ...base, claimed: 2, evidence: 4, labels: ["claimed", "evidence_supported"] }
  assert.equal(requirementState(r), "evidence")
  assert.equal(requirementOutcome(r), "unknown")
})

test("only a graded level is compared with the required level", () => {
  assert.equal(requirementOutcome({ ...base, claimed: 1, assessed: 3, labels: ["assessed"] }), "met")
  assert.equal(requirementOutcome({ ...base, claimed: 4, assessed: 2, labels: ["assessed"] }), "below")
  assert.equal(requirementOutcome({ ...base, claimed: 2, assessed: 0, labels: ["assessed"] }), "below")
  assert.equal(requirementState({ ...base, assessed: 0, labels: ["assessed"] }), "assessed")
})

test("insufficient evidence and not assessed are distinct states", () => {
  assert.equal(requirementState({ ...base, claimed: 2, labels: ["claimed", "insufficient_evidence"] }), "insufficient")
  assert.equal(requirementState(base), "not_assessed")
})

test("next steps follow the evidence and what is open", () => {
  assert.match(nextAction(base, true), /Add it to your skills, then take the assessment/)
  assert.match(nextAction(base, false), /Add it to your skills/)
  assert.match(nextAction({ ...base, claimed: 2 }, true), /Take the assessment/)
  assert.match(nextAction({ ...base, claimed: 2 }, false), /No graded assessment is open/)
  assert.match(nextAction({ ...base, claimed: 2, assessed: 1 }, true), /retake the assessment to reach level 3/)
  assert.match(nextAction({ ...base, claimed: 2, assessed: 3 }, true), /Requirement met/)
})
