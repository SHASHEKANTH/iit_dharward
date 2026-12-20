import assert from "node:assert/strict"
import { test } from "node:test"
import { createClient } from "@supabase/supabase-js"
import {
  checkEmployerSignup, checkRecruiterLogin, recruiterLoginEmail, signUpEmployer,
} from "../src/lib/recruiterAuth.ts"

const domain = "recruiters.hiskill.invalid"
const good = {
  email: " Hiring@Example.ORG ", password: "correct horse battery", confirm: "correct horse battery",
  fullName: " Asha Rao ", company: " Hubli Analytics ", jobTitle: "",
}

function client(respond) {
  const calls = []
  const auth = createClient("https://mock.invalid", "mock", {
    global: {
      fetch: async (url, init) => {
        const path = new URL(url).pathname.split("/").pop()
        calls.push({ path, body: init.body ? JSON.parse(init.body) : null })
        if (path === "logout") return new Response(null, { status: 204 })
        return respond(path)
      },
    },
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  }).auth
  return { auth, calls }
}

test("usernames map to the synthetic domain; emails are used as typed", () => {
  assert.equal(recruiterLoginEmail(" Priya.HR ", domain), "priya.hr@recruiters.hiskill.invalid")
  assert.equal(recruiterLoginEmail(" Hiring@Example.ORG ", domain), "hiring@example.org")
  assert.equal(checkRecruiterLogin("priya.hr"), "")
  assert.equal(checkRecruiterLogin("hiring@example.org"), "")
  assert.match(checkRecruiterLogin("a"), /Usernames/)
  assert.match(checkRecruiterLogin("bad@address"), /valid work email/)
})

test("sign-up form checks", () => {
  assert.equal(checkEmployerSignup(good), "")
  assert.match(checkEmployerSignup({ ...good, company: " x " }), /company name/)
  assert.match(checkEmployerSignup({ ...good, fullName: " " }), /your name/)
  assert.match(checkEmployerSignup({ ...good, password: "short", confirm: "short" }), /12 characters/)
  assert.match(checkEmployerSignup({ ...good, confirm: "different password" }), /don't match/)
})

test("sign-up asks only for the employer account type, never a role", async () => {
  const { auth, calls } = client(() => Response.json({ id: "u1", email: "hiring@example.org", identities: [] }))
  const result = await signUpEmployer(auth, good, "https://app.invalid/auth/callback")
  assert.deepEqual(result, { confirm: true })
  const signup = calls.find(c => c.path === "signup")
  assert.equal(signup.body.email, "hiring@example.org")
  assert.deepEqual(signup.body.data, {
    account_type: "employer", display_name: "Asha Rao", company_name: "Hubli Analytics",
  })
  assert.equal(JSON.stringify(signup.body).includes("role"), false)
})

test("invalid forms never reach the server; provider errors are explained", async () => {
  const { auth, calls } = client(() => Response.json({ error_code: "user_already_exists", msg: "x" }, { status: 422 }))
  await assert.rejects(signUpEmployer(auth, { ...good, confirm: "nope" }, "/"), /don't match/)
  assert.equal(calls.length, 0)
  await assert.rejects(signUpEmployer(auth, good, "/"), /already uses this email/)
  const down = client(() => new Response("down", { status: 503 }))
  await assert.rejects(signUpEmployer(down.auth, good, "/"), /unavailable/)
})

test("an unconfirmed email says so instead of a generic failure", async () => {
  const { authenticateRecruiter, EmailNotConfirmed } = await import("../src/lib/recruiterAuth.ts")
  const { auth } = client(() => Response.json({ error_code: "email_not_confirmed", msg: "Email not confirmed" }, { status: 400 }))
  await assert.rejects(authenticateRecruiter(auth, "hiring@example.org", "correct horse battery", false), (err) => {
    assert.ok(err instanceof EmailNotConfirmed)
    assert.equal(err.email, "hiring@example.org")
    assert.match(err.message, /Confirm your email/)
    return true
  })
})
