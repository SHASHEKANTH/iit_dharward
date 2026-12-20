import assert from "node:assert/strict"
import { test } from "node:test"
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import {
  authenticateRecruiter, changeRecruiterPassword, recruiterDestination, syntheticEmail,
} from "../src/lib/recruiterAuth.ts"

const email = syntheticEmail("  Priya.HR ", " Recruiters.HiSkill.Invalid ")

// Real auth-js request encoding, session persistence and logout, in-memory HTTP boundary.
function fixture(role = "recruiter", ready = true) {
  const storage = new Map()
  const password = randomUUID()
  const code = randomUUID()
  const user = {
    id: randomUUID(), email, app_metadata: { role, recruiter_password_set: ready },
    user_metadata: { role: "recruiter", password_set: true },
  }
  let current = password
  let consumed = false
  let suspended = false
  const fail = error_code => Response.json({ error_code, msg: "private detail" }, { status: 400 })
  async function fetch(url, init) {
    const path = new URL(url).pathname.split("/").pop()
    const body = init.body ? JSON.parse(init.body) : {}
    if (path === "logout") return new Response(null, { status: 204 })
    if (path === "user") {
      if (init.method === "PUT") {
        assert.equal(body.data, undefined)
        assert.equal(typeof body.password, "string")
        current = body.password
        user.app_metadata.recruiter_password_set = true
      }
      return Response.json(user)
    }
    if (suspended) return fail("user_banned")
    if (path === "verify") {
      if (body.type !== "recovery" || body.email !== email || body.token !== code || consumed) return fail("otp_expired")
      consumed = true
    } else {
      assert.equal(path, "token")
      if (body.email !== email || body.password !== current) return fail("invalid_credentials")
    }
    return Response.json({ access_token: randomUUID(), refresh_token: randomUUID(),
      expires_in: 3600, token_type: "bearer", user })
  }
  const client = () => createClient("https://mock.invalid", "mock", {
    global: { fetch },
    auth: {
      autoRefreshToken: false, detectSessionInUrl: false, persistSession: true,
      storageKey: user.id, flowType: "pkce",
      storage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      },
    },
  }).auth
  return { client, code, password, suspend() { suspended = true } }
}

test("normalizes login email with the same domain as provisioning", () => {
  assert.equal(email, "priya.hr@recruiters.hiskill.invalid")
})

for (const ready of [false, true]) {
  test(ready ? "reset invalidates old password" : "first setup and single-use code", async () => {
    const f = fixture("recruiter", ready)
    const auth = f.client()
    assert.equal(await authenticateRecruiter(auth, email, f.code, true), "/recruiter/set-password")
    const next = randomUUID()
    await changeRecruiterPassword(auth, next)
    assert.equal((await auth.getSession()).data.session, null)
    await assert.rejects(authenticateRecruiter(auth, email, f.code, true), /expired/)
    await assert.rejects(authenticateRecruiter(auth, email, f.password, false), /Sign-in failed/)
    assert.equal(await authenticateRecruiter(auth, email, next, false), "/recruiter")
  })
}

test("legacy password login ignores forged user metadata, including after reload", async () => {
  const f = fixture("recruiter", false)
  assert.equal(await authenticateRecruiter(f.client(), email, f.password, false), "/recruiter/set-password")
  const session = (await f.client().getSession()).data.session
  assert.equal(recruiterDestination(session.user), "/recruiter/set-password")
})

test("normal login, session restoration and password change", async () => {
  const f = fixture()
  await authenticateRecruiter(f.client(), email, f.password, false)
  const restored = f.client()
  assert.equal((await restored.getSession()).data.session.user.app_metadata.role, "recruiter")
  const next = randomUUID()
  await changeRecruiterPassword(restored, next)
  assert.equal(await authenticateRecruiter(restored, email, next, false), "/recruiter")
})

for (const role of ["student", "admin", null]) {
  test("denies non-recruiter role " + role + " and clears the session", async () => {
    const f = fixture(role)
    const auth = f.client()
    await assert.rejects(authenticateRecruiter(auth, email, f.password, false), /verified/)
    assert.equal((await auth.getSession()).data.session, null)
  })
}

test("invalid password and suspension do not persist sessions or log private fields", async t => {
  const warn = t.mock.method(console, "warn", () => {})
  const f = fixture()
  const auth = f.client()
  await assert.rejects(authenticateRecruiter(auth, email, randomUUID(), false), /Sign-in failed/)
  f.suspend()
  await assert.rejects(authenticateRecruiter(auth, email, f.password, false), /Sign-in failed/)
  assert.equal((await auth.getSession()).data.session, null)
  assert.deepEqual(warn.mock.calls.map(c => c.arguments[1]), [
    { stage: "password", status: 400, code: "invalid_credentials" },
    { stage: "password", status: 400, code: "user_banned" },
  ])
})

test("a username typo cannot redeem the recovery code", async () => {
  const f = fixture()
  const auth = f.client()
  await assert.rejects(authenticateRecruiter(auth, "other@example.invalid", f.code, true))
  assert.equal((await auth.getSession()).data.session, null)
  assert.equal(await authenticateRecruiter(auth, email, f.code, true), "/recruiter/set-password")
})
