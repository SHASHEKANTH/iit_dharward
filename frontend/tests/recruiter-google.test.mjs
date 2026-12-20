import test from "node:test"
import assert from "node:assert/strict"
import { finishGoogle, googleExchange, googleMessage, googleProviderEnabled, startGoogle } from "../src/lib/recruiterGoogle.ts"

function fixture(t, role = "recruiter", status = "approved") {
  const memory = new Map()
  const redirects = []
  globalThis.sessionStorage = {
    setItem: (k, v) => memory.set(k, v),
    getItem: k => memory.get(k),
    removeItem: k => memory.delete(k),
  }
  globalThis.window = { location: { origin: "https://portal.example", assign: url => redirects.push(url) } }
  t.after(() => { delete globalThis.window; delete globalThis.sessionStorage })
  const user = { id: "current", app_metadata: { role }, user_metadata: { role: "recruiter" } }
  const redirect = () => ({ data: { flowId: "flow", url: "https://auth.example/authorize" }, error: null })
  const auth = {
    setSession: t.mock.fn(() => ({ data: { user }, error: null })),
    signInWithOAuth: t.mock.fn(redirect),
    linkIdentity: t.mock.fn(redirect),
    exchangeCodeForSession: t.mock.fn(() => ({ data: { session: { user } }, error: null })),
    getUser: t.mock.fn(() => ({ data: { user }, error: null })),
    signOut: t.mock.fn(),
  }
  const main = { auth: {
    signOut: t.mock.fn(),
    getSession: t.mock.fn(() => ({ data: { session: null }, error: null })),
    setSession: t.mock.fn(() => ({ data: { user }, error: null })),
  } }
  const client = { auth, main, rpc: t.mock.fn(() => ({ data: status, error: null })) }
  const finish = (query = "code=test&sb_flow_id=flow") => finishGoogle(main, () => client, new URLSearchParams(query))
  return { client, auth, redirects, finish }
}

test("approved Google callback uses PKCE, checks server status and keeps the session", async t => {
  const { client, auth, finish, redirects } = fixture(t)
  await startGoogle(client.main, () => client)
  const options = auth.signInWithOAuth.mock.calls[0].arguments[0]
  assert.equal(options.provider, "google")
  assert.equal(options.options.redirectTo, "https://portal.example/recruiter/google/callback")
  assert.deepEqual(redirects, ["https://auth.example/authorize"])
  assert.equal(await finish(), "approved")
  assert.deepEqual(auth.exchangeCodeForSession.mock.calls[0].arguments, ["test", { flowId: "flow" }])
  assert.equal(client.rpc.mock.calls[0].arguments[0], "recruiter_google_status")
  assert.equal(auth.signOut.mock.callCount(), 0)
  assert.equal(client.main.auth.setSession.mock.callCount(), 1)
  assert.equal(await finish(), "expired")
  assert.equal(auth.exchangeCodeForSession.mock.callCount(), 1)
})

for (const role of ["student", "admin", null]) {
  test("Google denies role " + role + " despite user-editable role", async t => {
    const { client, auth, finish } = fixture(t, role)
    await startGoogle(client.main, () => client)
    assert.equal(await finish(), "unauthorized")
    assert.equal(client.rpc.mock.callCount(), 0)
    assert.deepEqual(auth.signOut.mock.calls[0].arguments, [{ scope: "local" }])
  })
}

for (const status of ["unregistered", "unauthorized", "suspended", "unverified", "revoked", "failed"]) {
  test("Google discards " + status + " recruiter session", async t => {
    const { client, auth, finish } = fixture(t, "recruiter", status)
    await startGoogle(client.main, () => client)
    assert.equal(await finish(), status)
    assert.equal(client.main.auth.setSession.mock.callCount(), 0)
    assert.ok(googleMessage(status))
    assert.equal(auth.signOut.mock.callCount(), 1)
  })
}

test("linking requires the already signed-in recruiter identity", async t => {
  const { client, auth, finish } = fixture(t)
  client.main.auth.getSession.mock.mockImplementation(() => ({ data: { session: { user: { id: "current" } } } }))
  await assert.rejects(startGoogle(client.main, () => client, "different"))
  assert.equal(auth.linkIdentity.mock.callCount(), 0)
  await startGoogle(client.main, () => client, "current")
  auth.getUser.mock.mockImplementationOnce(() => ({ data: { user: { id: "different" } } }))
  assert.equal(auth.linkIdentity.mock.callCount(), 1)
  assert.equal(await finish(), "unauthorized")
  assert.equal(auth.signOut.mock.callCount(), 1)
  await startGoogle(client.main, () => client, "current")
  assert.equal(await finish(), "approved")
})

test("missing state, cancellation and banned accounts never reuse a cached session", async t => {
  const { client, auth, finish } = fixture(t)
  assert.equal(await finish(), "expired")
  await startGoogle(client.main, () => client)
  assert.equal(await finish("error=access_denied"), "cancelled")
  await startGoogle(client.main, () => client)
  assert.equal(await finish("error_code=user_banned"), "suspended")
  assert.equal(auth.exchangeCodeForSession.mock.callCount(), 0)
  assert.equal(auth.getUser.mock.callCount(), 0)
})

test("callback cannot choose another flow or overwrite a different signed-in account", async t => {
  const { client, auth, finish } = fixture(t)
  await startGoogle(client.main, () => client)
  assert.equal(await finish("code=test&sb_flow_id=other"), "expired")
  assert.equal(auth.exchangeCodeForSession.mock.callCount(), 0)
  await startGoogle(client.main, () => client)
  client.main.auth.getSession.mock.mockImplementation(() => ({ data: { session: { user: { id: "other" } } } }))
  assert.equal(await finish("code=test"), "expired")
  assert.deepEqual(auth.exchangeCodeForSession.mock.calls[0].arguments, ["test", { flowId: "flow" }])
  assert.equal(client.main.auth.setSession.mock.callCount(), 0)
})

test("real Auth SDK carries the PKCE verifier across page loads without persisting the exchanged session", async t => {
  const memory = new Map()
  globalThis.sessionStorage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  }
  t.after(() => { delete globalThis.sessionStorage })
  const endpoint = "https://mock.invalid"
  const create = () => googleExchange(endpoint, "mock", "test")
  const first = create()
  const { data } = await first.auth.signInWithOAuth({
    provider: "google", options: { skipBrowserRedirect: true, redirectTo: "https://portal.example/recruiter/google/callback" },
  })
  assert.ok(data.flowId)
  const challenge = new URL(data.url).searchParams.get("code_challenge")
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(new URL(url).searchParams.get("grant_type"), "pkce")
    const { code_verifier } = JSON.parse(request.body)
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code_verifier))
    assert.equal(Buffer.from(hash).toString("base64url"), challenge)
    return Response.json({ access_token: crypto.randomUUID(), refresh_token: crypto.randomUUID(),
      user: { id: "current" }, expires_in: 3600, token_type: "bearer" })
  })
  const callback = create()
  const result = await callback.auth.exchangeCodeForSession("test", { flowId: data.flowId })
  assert.equal(result.error, null)
  assert.ok((await callback.auth.getSession()).data.session)
  assert.equal((await create().auth.getSession()).data.session, null)
  assert.ok([...memory.keys()].every(name => name.endsWith("-code-verifier")))
})

test("a role change during promotion clears the new main session", async t => {
  const { client, finish } = fixture(t)
  await startGoogle(client.main, () => client)
  client.main.auth.setSession.mock.mockImplementationOnce(() => ({
    data: { user: { id: "current", app_metadata: { role: "student" } } },
  }))
  assert.equal(await finish(), "unauthorized")
  assert.equal(client.main.auth.signOut.mock.callCount(), 1)
})

test("a failed status request never replaces the main session", async t => {
  const { client, auth, finish } = fixture(t)
  await startGoogle(client.main, () => client)
  client.rpc.mock.mockImplementationOnce(() => ({ data: null, error: { code: "unavailable" } }))
  assert.equal(await finish(), "failed")
  assert.equal(client.main.auth.setSession.mock.callCount(), 0)
  assert.equal(auth.signOut.mock.callCount(), 1)
})

test("Google provider check reads the public settings and tolerates failures", async () => {
  const calls = []
  const reply = (status, body) => async (url, init) => {
    calls.push([url, init.headers.apikey])
    return { ok: status === 200, json: async () => body }
  }
  assert.equal(await googleProviderEnabled("https://p.supabase.co/", "pub", reply(200, { external: { google: false } })), false)
  assert.deepEqual(calls[0], ["https://p.supabase.co/auth/v1/settings", "pub"])
  assert.equal(await googleProviderEnabled("https://p.supabase.co", "pub", reply(200, { external: { google: true } })), true)
  assert.equal(await googleProviderEnabled("https://p.supabase.co", "pub", reply(500, {})), null)
  assert.equal(await googleProviderEnabled("https://p.supabase.co", "pub", reply(200, { nothing: 1 })), null)
  assert.equal(await googleProviderEnabled("https://p.supabase.co", "pub", async () => { throw new Error("offline") }), null)
})
