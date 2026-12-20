import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { Link, NavLink, Outlet, useLocation } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { Building2, Check, MapPin, Menu, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { supabase, explain } from "@/lib/supabase"
import { homeFor, useAuth } from "@/lib/auth"
import { date, salary, workMode } from "@/lib/format"
import type { Enums } from "@/lib/database.types"
import {
  Empty,
  LoadError,
  Loading,
  Logo,
  Notice,
  SelectField,
  State,
  Submit,
  TextArea,
  TextField,
  gap,
  useTitle,
} from "@/ui"

/* ------------------------------------------------------------------ layout */

export function SiteLayout() {
  const { session, role } = useAuth()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="site-header" data-open={open}>
        <div className="container">
          <Logo />
          <nav className="site-nav" aria-label="Main">
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/jobs">Jobs</NavLink>
            <NavLink to="/about">How it works</NavLink>
            <NavLink to="/employers">For employers</NavLink>
            {!session && (
              <NavLink to="/sign-in" className="nav-mobile-only">
                Sign in
              </NavLink>
            )}
          </nav>
          <div className="site-actions">
            {session ? (
              <Button asChild>
                <Link to={homeFor(role)}>Open your dashboard</Link>
              </Button>
            ) : (
              <>
                <Link className="text-link" to="/sign-in">
                  Sign in
                </Link>
                <Button asChild>
                  <Link to="/register">Create account</Link>
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="menu-toggle"
              aria-expanded={open}
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </Button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="stack" style={gap(8)}>
            <Logo />
            <p>Skill evidence for students in India.</p>
          </div>
          <nav className="footer-links" aria-label="Footer">
            <Link to="/jobs">Jobs</Link>
            <Link to="/about">How it works</Link>
            <Link to="/employers">For employers</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/recruiter/sign-in">Recruiter sign-in</Link>
          </nav>
        </div>
      </footer>
    </>
  )
}

/* -------------------------------------------------------------------- home */

function Specimen() {
  return (
    <figure className="specimen" aria-label="Example of a skill record">
      <div className="specimen-head">
        <h2>SQL</h2>
        <State tone="line">Example record</State>
      </div>
      <pre className="code" aria-label="Excerpt from a student's project file">
        <span className="ln">3</span>SELECT c.name, COUNT(o.id) AS orders{"\n"}
        <span className="ln">4</span>FROM customers c{"\n"}
        <span className="hit">
          <span className="ln">5</span>LEFT JOIN orders o ON o.customer_id = c.id
        </span>
        {"\n"}
        <span className="ln">6</span>GROUP BY c.name;
      </pre>
      <div className="specimen-finding bracket">
        <strong>Keeps customers who have no orders</strong>
        <p className="muted small">
          Line 5 uses a LEFT JOIN, so the report still lists every customer. The student explained
          this choice in their own words.
        </p>
      </div>
      <div className="specimen-meta">
        <State tone="teal">Evidence-supported</State>
        <span>From a submitted project file, line 5</span>
      </div>
    </figure>
  )
}

export function Home() {
  useTitle("")
  const { session, role } = useAuth()
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <h1 className="display">
              <span>Don't just claim your skills.</span>
              <span>Prove them.</span>
            </h1>
            <p className="lede">
              HI Skill links each skill on your profile to the work that shows it: the file, the
              line, and your explanation. Employers see the evidence, not just a list of keywords.
            </p>
            <div className="row hero-actions">
              {session ? (
                <Button asChild size="lg">
                  <Link to={homeFor(role)}>Open your dashboard</Link>
                </Button>
              ) : (
                <Button asChild size="lg">
                  <Link to="/register">Create a free student account</Link>
                </Button>
              )}
              <Button asChild size="lg" variant="outline">
                <Link to="/jobs">Browse open jobs</Link>
              </Button>
            </div>
          </div>
          <Specimen />
        </div>
      </section>

      <section className="section section-alt" aria-labelledby="how-title">
        <div className="container">
          <div className="section-head">
            <h2 id="how-title">From a claim to evidence in three steps</h2>
            <p>Everything you add stays private until you choose to share it with an employer.</p>
          </div>
          <ol className="steps" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            <li className="step">
              <span className="step-number">Step 1</span>
              <h3>Claim the skills you have</h3>
              <p>
                Pick from 32 skills across programming, data, web, testing and workplace
                communication, and say honestly how strong you are.
              </p>
            </li>
            <li className="step">
              <span className="step-number">Step 2</span>
              <h3>Add the projects that show them</h3>
              <p>
                Upload your files, link your repository and describe what you personally built.
                Files are stored privately and only you can open them.
              </p>
            </li>
            <li className="step">
              <span className="step-number">Step 3</span>
              <h3>Apply with your record</h3>
              <p>
                When you apply, you choose which projects the employer sees. You can follow every
                stage of your application and withdraw at any time.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="section" aria-labelledby="labels-title">
        <div className="container">
          <div className="section-head">
            <h2 id="labels-title">Labels that say exactly what is known</h2>
            <p>
              HI Skill never calls a skill “verified”. Each label states what supports it, so nobody
              reads more into a profile than the evidence shows.
            </p>
          </div>
          <div className="legend">
            <div>
              <State tone="line">Claimed</State>
              <p>You say you have the skill. Nothing has been checked yet.</p>
            </div>
            <div>
              <State tone="teal">Evidence-supported</State>
              <p>A submitted project contains work that shows the skill, with the exact location.</p>
            </div>
            <div>
              <State tone="teal">Assessed</State>
              <p>
                You completed a practical assessment for the skill. Assessments are being prepared
                and are not open yet.
              </p>
            </div>
            <div>
              <State>Insufficient evidence</State>
              <p>What was submitted doesn't show the skill clearly enough. Add more and try again.</p>
            </div>
          </div>
          <p className="muted measure" style={{ marginTop: 24 }}>
            Answers are judged on technical reasoning only. Writing in Kannada, Hindi or English,
            your accent, your college and the length of your answer never change a result.
          </p>
        </div>
      </section>

      <section className="section section-alt" aria-labelledby="jobs-title">
        <div className="container">
          <div className="spread" style={{ marginBottom: 28 }}>
            <div className="section-head" style={{ margin: 0 }}>
              <h2 id="jobs-title">Recently posted jobs</h2>
              <p>Every employer is checked by HI Skill before they can publish a vacancy.</p>
            </div>
            <Button asChild variant="outline">
              <Link to="/jobs">See all jobs</Link>
            </Button>
          </div>
          <JobList limit={5} />
        </div>
      </section>

      <section className="section band" aria-labelledby="employers-title">
        <div className="container band-grid">
          <div className="section-head" style={{ margin: 0 }}>
            <h2 id="employers-title">Hiring freshers? See what they can actually do.</h2>
            <p>
              Recruiter accounts are created by HI Skill after we confirm your company, so students
              only ever hear from real employers.
            </p>
          </div>
          <div className="stack" style={gap(24)}>
            <ul className="band-list">
              <li>
                <Check size={18} aria-hidden /> Post vacancies with the skills and level you need
              </li>
              <li>
                <Check size={18} aria-hidden /> Review the evidence each applicant chose to share
              </li>
              <li>
                <Check size={18} aria-hidden /> Move applicants through clear stages, with reasons
              </li>
            </ul>
            <div className="row">
              <Button asChild size="lg" variant="outline">
                <Link to="/employers">Request a recruiter account</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

/* -------------------------------------------------------------------- jobs */

type JobFilter = {
  text?: string
  mode?: Enums<"work_mode"> | ""
  limit?: number
  /** Replaces the "build your profile" prompt when nothing is open (used inside the portal). */
  emptyAction?: ReactNode
}

function usePublicJobs({ text = "", mode = "", limit }: JobFilter) {
  return useQuery({
    queryKey: ["public-jobs", text, mode, limit],
    queryFn: async () => {
      let query = supabase
        .from("jobs")
        .select(
          "id, title, location, work_mode, experience, salary_min, salary_max, published_at, closes_at, companies(name), job_skills(skills(name))",
        )
        .eq("status", "confirmed")
        .order("published_at", { ascending: false })
      if (mode) query = query.eq("work_mode", mode)
      const clean = text.trim().replace(/[%,()*]/g, " ")
      if (clean) query = query.or(`title.ilike.%${clean}%,location.ilike.%${clean}%`)
      if (limit) query = query.limit(limit)
      const { data, error } = await query
      if (error) throw new Error(explain(error))
      return data
    },
  })
}

export function JobList(filter: JobFilter) {
  const jobs = usePublicJobs(filter)
  if (jobs.isLoading) return <Loading rows={filter.limit ?? 4} />
  if (jobs.error) return <LoadError error={jobs.error} retry={() => jobs.refetch()} />
  if (!jobs.data?.length)
    return (
      <Empty
        title={filter.text || filter.mode ? "No jobs match your search" : "No jobs are open right now"}
        action={
          filter.text || filter.mode
            ? undefined
            : (filter.emptyAction ?? (
                <Button asChild variant="outline">
                  <Link to="/register">Build your profile while you wait</Link>
                </Button>
              ))
        }
      >
        {filter.text || filter.mode
          ? "Try a different word or clear the filters."
          : "New vacancies appear here as soon as a verified employer publishes them. Add your skills and projects now so you're ready to apply."}
      </Empty>
    )
  return (
    <div className="job-list">
      {jobs.data.map((job) => {
        const pay = salary(job.salary_min, job.salary_max)
        return (
          <Link key={job.id} to={`/jobs/${job.id}`} className="job-row">
            <div className="stack" style={gap(6)}>
              <h3>{job.title}</h3>
              <div className="job-facts">
                <span className="row" style={gap(6)}>
                  <Building2 size={15} aria-hidden /> {job.companies?.name}
                </span>
                <span className="row" style={gap(6)}>
                  <MapPin size={15} aria-hidden /> {job.location}, {workMode[job.work_mode]}
                </span>
                {pay && <span>{pay}</span>}
              </div>
              {job.job_skills.length > 0 && (
                <div className="chips" style={{ marginTop: 4 }}>
                  {job.job_skills.slice(0, 5).map((s, i) => (
                    <State key={i}>{s.skills?.name}</State>
                  ))}
                </div>
              )}
            </div>
            <span className="muted small">
              Posted {date(job.published_at)}
              {job.closes_at && <>, closes {date(job.closes_at)}</>}
            </span>
          </Link>
        )
      })}
    </div>
  )
}

export function Jobs() {
  useTitle("Jobs")
  const [text, setText] = useState("")
  const [mode, setMode] = useState<Enums<"work_mode"> | "">("")
  const [applied, setApplied] = useState({ text: "", mode: "" as Enums<"work_mode"> | "" })
  return (
    <div className="page">
      <div className="container stack" style={gap(32)}>
        <div className="section-head" style={{ margin: 0 }}>
          <h1 className="page-title">Open jobs</h1>
          <p>Vacancies from employers checked by HI Skill. Nothing here is copied from other sites.</p>
          <p className="muted small">
            Students can also browse live vacancies across India in the{" "}
            <Link className="link" to="/student/jobs">
              job market
            </Link>{" "}
            after signing in.
          </p>
        </div>
        <form
          className="row"
          role="search"
          style={{ alignItems: "end" }}
          onSubmit={(e) => {
            e.preventDefault()
            setApplied({ text, mode })
          }}
        >
          <TextField
            label="Role or city"
            placeholder="For example: data analyst, Bengaluru"
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{ minWidth: "min(360px, 80vw)" }}
          />
          <SelectField
            label="Work mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as Enums<"work_mode"> | "")}
            options={[
              ["", "Any"],
              ["on_site", "On-site"],
              ["hybrid", "Hybrid"],
              ["remote", "Remote"],
            ]}
          />
          <Button type="submit">
            <Search aria-hidden /> Search
          </Button>
        </form>
        <JobList text={applied.text} mode={applied.mode} />
      </div>
    </div>
  )
}

/* ---------------------------------------------------------- static pages */

function Prose({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  useTitle(title)
  return (
    <div className="page">
      <div className="container">
        <article className="prose">
          <h1 className="page-title">{title}</h1>
          {intro && <p className="lede" style={{ marginTop: 0 }}>{intro}</p>}
          {children}
        </article>
      </div>
    </div>
  )
}

export function About() {
  return (
    <Prose
      title="How HI Skill works"
      intro="HI Skill turns the skills on your CV into a record an employer can check, and keeps you in control of who sees it."
    >
      <h2>For students</h2>
      <ul>
        <li>Create a free account with your email address and confirm it.</li>
        <li>Claim skills from the HI Skill list and choose your honest level for each one.</li>
        <li>
          Add projects with files, a repository link and a description of your own contribution.
          Submitting a project freezes it, so the record can't change after an employer sees it.
        </li>
        <li>Apply to jobs and decide which submitted projects each employer receives.</li>
      </ul>
      <h2>What is not open yet</h2>
      <p>
        Practical assessments and the automatic evidence review are still being built and tested.
        Until they open, every skill shows as Claimed. We will never show a label that the evidence
        doesn't support.
      </p>
      <h2>Fair by design</h2>
      <p>
        Reviews look only at technical reasoning. Language, fluency, accent, answer length, gender,
        name and college are never part of a result. A correct answer in Kannada counts exactly the
        same as a correct answer in English.
      </p>
      <p>
        <Link className="link" to="/register">
          Create your account
        </Link>
      </p>
    </Prose>
  )
}

export function Employers() {
  return (
    <Prose
      title="Hire with HI Skill"
      intro="Recruiter accounts are created by HI Skill after we check that your company is real. There is no public sign-up for employers."
    >
      <h2>How to get an account</h2>
      <ul>
        <li>Send us your company name, website and the work email of the person who will hire.</li>
        <li>We confirm the company and create a recruiter username and a one-time password.</li>
        <li>You sign in, set your own password and publish jobs once your company is verified.</li>
      </ul>
      <p>
        <Link className="link" to="/contact?topic=jobs">
          Request a recruiter account
        </Link>
      </p>
      <p className="muted">
        Already have an account?{" "}
        <Link className="link" to="/recruiter/sign-in">
          Recruiter sign-in
        </Link>
      </p>
    </Prose>
  )
}

export function Privacy() {
  return (
    <Prose title="Privacy" intro="Plain answers about what HI Skill stores and who can see it.">
      <h2>What we store</h2>
      <ul>
        <li>Your email address, name and the profile details you choose to add.</li>
        <li>The skills you claim and the projects and files you upload.</li>
        <li>Your applications and the record of each change of stage.</li>
      </ul>
      <h2>Who can see it</h2>
      <ul>
        <li>Your files are kept in private storage. Only you can open them.</li>
        <li>
          An employer sees your details only when you apply to their job, and only the projects you
          select for that application.
        </li>
        <li>Profile discovery is off until you turn it on.</li>
        <li>HI Skill administrators can see account details to keep the service safe.</li>
      </ul>
      <h2>Deleting your account</h2>
      <p>
        Ask us through the contact page and we delete your account and files within 30 days. An
        audit record of administrator actions is kept, without your personal details.
      </p>
      <p>
        <Link className="link" to="/contact?topic=privacy">
          Contact us about privacy
        </Link>
      </p>
    </Prose>
  )
}

export function Contact() {
  useTitle("Contact")
  const location = useLocation()
  const initialTopic = new URLSearchParams(location.search).get("topic") ?? "account"
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle")
  const [error, setError] = useState("")

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setState("sending")
    setError("")
    const { error } = await supabase.from("support_messages").insert({
      topic: String(form.get("topic")),
      reply_to: String(form.get("reply_to")).trim(),
      message: String(form.get("message")).trim(),
    })
    if (error) {
      setError(explain(error))
      setState("idle")
    } else setState("sent")
  }

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 640 }}>
        <div className="stack" style={gap(28)}>
          <div className="section-head" style={{ margin: 0 }}>
            <h1 className="page-title">Contact HI Skill</h1>
            <p>We reply by email, usually within two working days.</p>
          </div>
          {state === "sent" ? (
            <Notice tone="success" title="Message sent">
              <p>We'll reply to the email address you gave.</p>
            </Notice>
          ) : (
            <form className="form" onSubmit={send}>
              {error && <Notice tone="error">{error}</Notice>}
              <SelectField
                label="What is it about?"
                name="topic"
                defaultValue={initialTopic}
                options={[
                  ["account", "My account"],
                  ["jobs", "A recruiter account or job"],
                  ["report", "My skill record"],
                  ["assessment", "Assessments"],
                  ["privacy", "Privacy or deleting my data"],
                  ["other", "Something else"],
                ]}
              />
              <TextField label="Your email" name="reply_to" type="email" required autoComplete="email" />
              <TextArea
                label="Message"
                name="message"
                required
                minLength={10}
                maxLength={4000}
                rows={6}
              />
              <div>
                <Submit pending={state === "sending"}>Send message</Submit>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

export function NotFound() {
  useTitle("Page not found")
  return (
    <div className="page">
      <div className="container stack" style={gap(16)}>
        <h1 className="page-title">This page doesn't exist</h1>
        <p className="muted">The link may be old or mistyped.</p>
        <div className="row">
          <Button asChild>
            <Link to="/">Go to the home page</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/jobs">Browse jobs</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
