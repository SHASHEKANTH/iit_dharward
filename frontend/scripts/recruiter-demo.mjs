// Opt-in loopback fixture. Never imported by the application or production build.
import { createServer } from "vite"
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const host = "127.0.0.1"
const port = 5174
const origin = `http://${host}:${port}`
const folder = join(process.env.LOCALAPPDATA || homedir(), "HI-Skill")
const file = join(folder, "recruiter-demo.json")
const random = () => randomBytes(32).toString("base64url")
const email = "jakkularohit@recruiters.hiskill.invalid"
const user = {
  id: "11111111-1111-4111-8111-111111111111", email, role: "authenticated",
  app_metadata: { role: "recruiter", recruiter_password_set: true },
  user_metadata: { display_name: "Rohit Jakkula" },
}
function credentials(password) {
  const salt = random()
  return { salt, hash: scryptSync(password, salt, 32).toString("hex") }
}
if (process.argv.includes("--seed")) {
  // Pipe the demo password on stdin, never use command arguments.
  const password = readFileSync(0, "utf8").replace(/[\r\n]+$/, "")
  if (password.length < 12) throw new Error("Use at least 12 characters.")
  mkdirSync(folder, { recursive: true })
  writeFileSync(file, JSON.stringify({
    ...credentials(password),
    company: {
      id: "22222222-2222-4222-8222-222222222222", name: "Dharwad Digital Labs",
      description: "We build software for local businesses and recruit early-career engineers.",
      website: "https://example.org", location: "Dharwad, Karnataka", status: "verified",
      created_at: "2026-06-01", verified_at: "2026-06-03",
    },
  }), { flag: "wx", mode: 0o600 })
  process.exit(0)
}

const state = JSON.parse(readFileSync(file, "utf8"))
const sessions = new Map()
function issue() {
  const expires_at = Math.floor(Date.now() / 1000) + 8 * 3600
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url")
  const claims = { sub: user.id, aal: "aal1", exp: expires_at, amr: [{ method: "password" }] }
  const access_token = [encode({ typ: "JWT", alg: "demo" }), encode(claims), random()].join(".")
  sessions.set(access_token, expires_at)
  return { user, access_token, refresh_token: random(), expires_at, expires_in: 28800, token_type: "bearer" }
}

async function demo(req, res, next) {
  if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
    res.writeHead(403).end()
    return
  }
  const url = new URL(req.url, origin)
  if (url.pathname === "/") return res.writeHead(302, { Location: "/recruiter/sign-in" }).end()
  if (!/^\/(auth|rest|api)\/v1\//.test(url.pathname)) return next()
  const route = req.method + " " + url.pathname
  function reply(data, code = 200) {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" })
    res.end(JSON.stringify(data))
  }
  let body = {}
  try {
    let input = ""
    req.setEncoding("utf8")
    for await (const chunk of req) {
      input += chunk
      if (input.length > 16384) return reply({}, 413)
    }
    if (input) body = JSON.parse(input)
    if (route === "POST /auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      if (body.email !== email || typeof body.password !== "string" ||
          !timingSafeEqual(scryptSync(body.password, state.salt, 32), Buffer.from(state.hash, "hex")))
        return reply({ error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400)
      return reply(issue())
    }
    const token = req.headers.authorization?.replace(/^Bearer /, "")
    if (!(sessions.get(token) > Date.now() / 1000)) return reply({ msg: "Sign in again" }, 401)
    const company = state.company
    switch (route) {
      case "POST /auth/v1/logout":
        sessions.delete(token)
        return reply(null, 204)
      case "GET /auth/v1/user": return reply(user)
      case "PUT /auth/v1/user":
        if (typeof body.password !== "string" || body.password.length < 12) return reply({}, 400)
        Object.assign(state, credentials(body.password))
        writeFileSync(file, JSON.stringify(state))
        for (const key of sessions.keys()) if (key !== token) sessions.delete(key)
        return reply(user)
      case "GET /rest/v1/users":
        return reply([{ id: user.id, display_name: "Rohit Jakkula", role: "recruiter", status: "active" }])
      case "GET /rest/v1/recruiter_accounts": return reply({ google_email: null })
      case "GET /rest/v1/recruiter_profiles":
        return reply([{ full_name: "Rohit Jakkula", job_title: "Talent Acquisition Lead",
          company_id: company.id, companies: company }])
      case "PATCH /rest/v1/companies":
        if (url.searchParams.get("id") !== "eq." + company.id) return reply({}, 403)
        for (const field of ["location", "description", "website"])
          if (typeof body[field] === "string") company[field] = body[field]
        writeFileSync(file, JSON.stringify(state))
        return reply(null, 204)
      case "GET /rest/v1/jobs":
        return reply(["confirmed", "confirmed", "confirmed", "draft"].map((status, id) => ({ id, status })))
      case "GET /rest/v1/job_applications":
        return reply(Array.from({ length: 24 }, (_, id) => ({
          id, stage: id < 3 ? "interview" : id < 10 ? "shortlisted" : "applied",
        })))
      default: return reply({ msg: "Unavailable in the local demo" }, 404)
    }
  } catch {
    return reply({ msg: "Demo request failed" }, 400)
  }
}

const server = await createServer({
  envFile: false,
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(origin),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("local-demo"),
    "import.meta.env.VITE_RECRUITER_EMAIL_DOMAIN": JSON.stringify("recruiters.hiskill.invalid"),
    "import.meta.env.VITE_API_URL": JSON.stringify("/api/v1"),
    "import.meta.env.VITE_RECRUITER_DEMO": "true",
  },
  server: { host, port, strictPort: true, cors: false },
  plugins: [{ name: "recruiter-demo", configureServer(vite) { vite.middlewares.use(demo) } }],
})
await server.listen()
console.log(origin + "/recruiter/sign-in")
