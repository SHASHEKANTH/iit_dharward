import { useState, type ReactNode } from "react"
import { ArrowUpRight, ArrowRight, ChevronLeft, ChevronRight, File, Menu, X } from "lucide-react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Action, Area, Choice, Intro, Language, LocalNotice, Logo, Note, TextField } from "./shared"
import { useDemo } from "./demo"
import { navigate, reports } from "./data"
import { Source } from "./Report"
import { cn } from "./lib/utils"

const steps = [
  [
    "Submit your project",
    "Describe what you built, which decisions were yours and how you tested your work. Add the project files that show your contribution.",
    "Try a project submission",
    "student/projects/new",
  ],
  [
    "Demonstrate your skills",
    "Answer a knowledge question, solve a practical task and explain a project decision in a short AI viva. You can respond in English, Hindi or Kannada.",
    "Try a sample assessment",
    "student/assessments/python",
  ],
  [
    "Share your report",
    "Inspect the evidence and the limits of each result. Choose whether recruiters can discover you or share a summary with one application.",
    "View example report",
    "student/reports/python",
  ],
]

export function PublicShell({ children, route }: { children: ReactNode; route: string }) {
  const [open, setOpen] = useState(false)
  const { reset } = useDemo()
  const close = () => setOpen(false)
  return (
    <div className="public-page">
      <header className="site-header">
        <div
          className="wrap nav-row"
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) {
              close()
              e.currentTarget.querySelector<HTMLButtonElement>(".mobile-menu")?.focus()
            }
          }}
        >
          <Logo />
          <Button
            className="mobile-menu"
            variant="outline"
            aria-controls="site-menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />} Menu
          </Button>
          <nav
            id="site-menu"
            aria-label="Main"
            className={cn("main-menu", open && "open")}
            onClick={close}
          >
            <div className="site-links">
              {[
                ["how", "How it works"],
                ["jobs", "Jobs"],
                ["about", "About"],
                ["contact", "Contact"],
              ].map(([path, text]) => (
                <a key={path} href={"#/" + path} aria-current={route === path ? "page" : undefined}>
                  {text}
                </a>
              ))}
            </div>
            <div className="site-auth">
              <a href="#/signin">Student sign in</a>
              <Button variant="outline" asChild>
                <a href="#/recruiter-login">
                  Recruiter sign in <ArrowUpRight data-icon="inline-end" />
                </a>
              </Button>
            </div>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <footer className="public-footer">
        <div className="wrap spread">
          <span>HI Skill · Local prototype</span>
          <div className="inline-links">
            <a href="#/privacy">Privacy</a>
            <a href="#/contact">Contact</a>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    "Reset the local demo? Your saved prototype changes in this tab will be removed.",
                  )
                ) {
                  reset()
                  navigate("")
                }
              }}
            >
              Reset demo
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}

function ExampleReport() {
  const [index, setIndex] = useState(0)
  const report = reports[index]
  return (
    <div className="report-stage">
      <article className="specimen" aria-label="Example skill report">
        <div className="specimen-top spread">
          <h2>
            <File strokeWidth={1.7} /> Example report
          </h2>
          <span>0{index + 1} / 03</span>
        </div>
        <div className="specimen-body">
          <div key={index} className="specimen-data enter" aria-live="polite" aria-atomic="true">
            <h3>{report.title}</h3>
            <p className="project-name">Library loans</p>
            <div className="bracket">
              <strong>{report.label}</strong>
              <span>{report.level}</span>
              <p>{report.finding}</p>
              <Source report={report} />
            </div>
          </div>
          <img
            className="book-art"
            src="/library.webp"
            alt=""
            width="810"
            height="648"
            fetchPriority="high"
          />
        </div>
        <div className="specimen-base spread">
          <a href={"#/student/reports/" + report.id}>
            View full report <ArrowUpRight />
          </a>
          <div className="flex gap-3">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous skill"
              onClick={() => setIndex((index + 2) % 3)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next skill"
              onClick={() => setIndex((index + 1) % 3)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </article>
    </div>
  )
}

export function Home() {
  return (
    <>
      <section className="wrap hero" aria-labelledby="headline">
        <div className="hero-intro">
          <h1 id="headline">
            <span>Don't just claim</span>{" "}
            <span>
              your skills.
              <img className="stamp" src="/stamp.webp" alt="" width="600" height="200" />
            </span>{" "}
            <span>Prove them.</span>
          </h1>
          <img className="phone-stamp" src="/stamp.webp" alt="" width="600" height="200" />
          <p>
            Show your part in a project, answer questions about it and choose what recruiters can see.
          </p>
          <Action to="register" large arrow>
            Create student account
          </Action>
        </div>
        <ExampleReport />
      </section>
      <section className="how-section" id="how">
        <div className="wrap how-grid">
          <div>
            <h2>How it works</h2>
            <p>From your first project to a skill report you control.</p>
          </div>
          <Accordion type="single" collapsible>
            {steps.map(([title, detail, action, link], i) => (
              <AccordionItem key={title} value={title}>
                <AccordionTrigger>
                  <span className="step-number">0{i + 1}</span>
                  {title}
                </AccordionTrigger>
                <AccordionContent>
                  <p>{detail}</p>
                  <a href={"#/" + link}>
                    {action} <ArrowRight size={18} />
                  </a>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>
    </>
  )
}

export function Account({ mode, destination }: { mode: string; destination?: string }) {
  const { state, update } = useDemo()
  const join = mode === "register"
  const recruiter = mode === "recruiter-login"
  const title = join ? "Create student account" : recruiter ? "Recruiter sign in" : "Student sign in"
  const [error, setError] = useState("")
  const [name, setName] = useState(join ? "" : state.name)
  const [org, setOrg] = useState("kaveri.hiring")
  const [skill, setSkill] = useState(state.skill)
  const [education, setEducation] = useState(join ? "" : state.education)
  const target = destination ? "student/jobs/" + destination : "student/home"
  return (
    <section className="public-content narrow enter">
      <Intro title={title}>
        {recruiter
          ? "Only administrators create recruiter accounts. Use an assigned demo username."
          : join
            ? "Set up a private profile for this session."
            : "Explore a project, your report and job matches in a sample student account."}
      </Intro>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (recruiter) {
            const username = org.trim().toLowerCase()
            if (
              !["kaveri.hiring", ...state.extraRecruiters].includes(username) ||
              state.suspended.includes(username)
            )
              return setError(
                "This demo account is unavailable. Check the assigned username or contact the administrator.",
              )
            update({ recruiter: username })
            navigate("recruiter/overview")
            return
          }
          if (join) {
            if (!name.trim() || !education.trim())
              return setError("Enter a display name and area of study.")
            update({ name: name.trim(), education: education.trim(), skill, joined: true })
          }
          navigate(target)
        }}
      >
        <FieldGroup>
          {join ? (
            <>
              <TextField
                label="Display name"
                placeholder="Choose a demo name"
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <TextField
                label="Area of study"
                placeholder="Computer science"
                value={education}
                maxLength={80}
                onChange={(e) => setEducation(e.target.value)}
                required
              />
              <Choice
                label="First skill"
                items={["Python", "SQL", "Git", "JavaScript", "Software testing"]}
                value={skill}
                onChange={(e) => setSkill(e.target.value)}
              />
              <label className="stack-label">
                Assessment language
                <Language />
              </label>
            </>
          ) : recruiter ? (
            <TextField
              label="Assigned demo username"
              value={org}
              onChange={(e) => setOrg(e.target.value)}
              autoComplete="off"
              required
              hint="The sample account is kaveri.hiring. No real password is needed."
            />
          ) : (
            <div className="bracket">
              <strong>{state.name}</strong>
              <p>
                {state.education} · {state.skill}
              </p>
              <p>{state.joined ? "Your local student profile" : "Sample student profile"}</p>
            </div>
          )}
          {error && <Note title={error} />}
          <LocalNotice />
          <Button type="submit">
            {join ? "Create demo profile" : recruiter ? "Open recruiter demo" : "Open student demo"}{" "}
            <ArrowRight data-icon="inline-end" />
          </Button>
          {join ? (
            <a className="text-link" href="#/signin">
              Already have a demo profile? Sign in
            </a>
          ) : recruiter ? (
            <a className="text-link" href="#/contact">
              Get help with access
            </a>
          ) : (
            <a className="text-link" href={"#/register" + (destination ? "/" + destination : "")}>
              Create student account
            </a>
          )}
        </FieldGroup>
      </form>
    </section>
  )
}

export function Information({ page }: { page: string }) {
  const { state, update } = useDemo()
  const [sent, setSent] = useState(false)
  const [topic, setTopic] = useState("Assessment help")
  const [message, setMessage] = useState("")
  if (page === "contact")
    return (
      <section className="public-content narrow enter">
        <Intro title="Contact HI Skill">
          Describe the issue you need help with. This demo saves a request to the local admin inbox.
        </Intro>
        {sent ? (
          <>
            <Note title="Request saved in this demo" success>
              No message was sent outside this browser.
            </Note>
            <Button
              onClick={() => {
                setMessage("")
                setSent(false)
              }}
            >
              Start another request
            </Button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              update(
                { messages: [{ topic, message }, ...state.messages] },
                "Demo support request created",
              )
              setSent(true)
            }}
          >
            <FieldGroup>
              <Choice
                label="Topic"
                items={[
                  "Assessment help",
                  "Account access",
                  "Privacy and sharing",
                  "Recruiter access",
                  "Other",
                ]}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
              <Area
                label="Message"
                placeholder="What happened?"
                value={message}
                maxLength={1000}
                required
                onChange={(e) => setMessage(e.target.value)}
              />
              <LocalNotice />
              <Button disabled={!message.trim()}>Save demo request</Button>
            </FieldGroup>
          </form>
        )}
      </section>
    )
  const about = page === "about"
  return (
    <section className="public-content prose-page enter">
      <Intro title={about ? "About HI Skill" : "Privacy in this demo"}>
        {about
          ? "A project can tell an employer more than a list of skills."
          : "You decide which evidence an employer can see."}
      </Intro>
      {about ? (
        <>
          <h2>Show your contribution</h2>
          <p>
            HI Skill helps students in India demonstrate their technical skills. Start with your own part
            of a project, complete a practical exercise and explain one of your decisions.
          </p>
          <h2>Read the evidence</h2>
          <p>
            A skill report keeps claims, project findings and test results separate. If something is
            missing, you can add evidence or request a review. A provisional finding cannot decide who
            gets hired.
          </p>
          <Action to="student/reports/python" arrow>
            Explore the example report
          </Action>
        </>
      ) : (
        <>
          <h2>Private by default</h2>
          <p>
            Discovery and individual job applications have separate controls. The recruiter demo can only
            see the sample summary you choose to share. Project files and practice answers stay out of
            the recruiter view.
          </p>
          <h2>One local session</h2>
          <p>
            This is a clickable prototype with simulated roles. Changes stay in this tab’s session
            storage. No account is created with a service, and no project files are transferred. Avoid
            real personal data. Use Reset demo in the footer to clear your changes.
          </p>
          <Action to="student/privacy">Manage demo sharing</Action>
        </>
      )}
    </section>
  )
}
