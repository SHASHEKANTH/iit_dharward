import { StrictMode, useLayoutEffect, useSyncExternalStore } from "react"
import { createRoot } from "react-dom/client"
import { DemoProvider } from "./demo"
import { Account, Home, Information, PublicShell } from "./Public"
import { Workspace } from "./Workspace"
import { Student } from "./Student"
import { Hiring, Admin } from "./Hiring"
import { Jobs } from "./Jobs"
import { Action, Intro } from "./shared"
import "./index.css"
import "./public.css"
import "./workspace.css"
import "./responsive.css"

function subscribe(change: () => void) {
  window.addEventListener("hashchange", change)
  return () => window.removeEventListener("hashchange", change)
}
function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const [role, page = "", id = "", detail = ""] = hash.slice(1).replace(/^\//, "").split("/")
  useLayoutEffect(() => {
    const current = document.querySelector("main h1")
    document.title =
      (!role || role === "how" ? "Prove your skills" : current?.textContent || "Demo") + " · HI Skill"
    if (role === "how") document.getElementById("how")?.scrollIntoView()
    else window.scrollTo(0, 0)
    if (hash) document.getElementById("main")?.focus({ preventScroll: true })
  }, [hash])
  const inside = ["student", "recruiter", "admin"].includes(role) && (role !== "admin" || page !== "")
  return (
    <>
      <a
        href="#main"
        className="skip"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById("main")?.focus()
        }}
      >
        Skip to content
      </a>
      {inside ? (
        <Workspace role={role} page={page} key={role}>
          <div key={hash}>
            {role === "student" ? (
              <Student page={page} id={id} detail={detail} />
            ) : role === "recruiter" ? (
              <Hiring page={page} id={id} />
            ) : (
              <Admin page={page} id={id} />
            )}
          </div>
        </Workspace>
      ) : (
        <PublicShell route={role} key={role === "how" ? "" : role}>
          {!role || role === "how" ? (
            <Home />
          ) : role === "jobs" ? (
            <section className="public-content">
              <Jobs id={page} key={page} />
            </section>
          ) : role === "admin" ? (
            <section className="public-content narrow">
              <Intro title="Admin demo">
                Use this separate local workspace to review fictional records. This prototype has no live
                administrator access.
              </Intro>
              <Action to="admin/overview">Open admin demo</Action>
            </section>
          ) : ["register", "signin", "recruiter-login"].includes(role) ? (
            <Account mode={role} destination={page} />
          ) : ["about", "privacy", "contact"].includes(role) ? (
            <Information page={role} />
          ) : (
            <section className="public-content">
              <Intro title="Page unavailable" />
              <Action to="">Return home</Action>
            </section>
          )}
        </PublicShell>
      )}
    </>
  )
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DemoProvider>
      <App />
    </DemoProvider>
  </StrictMode>,
)
