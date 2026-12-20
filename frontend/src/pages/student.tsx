import { AssessmentSummary } from "@/pages/assessments"
import { ClipboardList } from "lucide-react"
import { Link } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BadgeCheck, BookOpen, BriefcaseBusiness, ClipboardCheck, FileStack, FileText, FolderGit2, House, Inbox, ListChecks, ListTodo, Sparkles, Target, TrendingUp, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CategoryBars, ChartFrame, LevelBars, LevelRadar, StageDonut, WeeklyBars } from "@/components/charts"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"
import { date, dateTime, levelLabel, stageLabel, workMode } from "@/lib/format"
import { stages, useEvidence, type Evidence, type Stage } from "@/lib/skills"
import { statusText, statusTone, summaryCounts, usePortfolio } from "@/lib/evidence"
import type { NavItem } from "@/pages/portal"
import { StatTile } from "@/pages/portal"
import { Empty, gap, LoadError, Loading, Notice, PageHead, State } from "@/ui"

export const studentNav: NavItem[] = [
  { to: "/student", label: "Overview", icon: House, end: true },
  { to: "/student/skill-profile", label: "My skill profile", icon: Target },
  { to: "/student/skills", label: "Claimed skills", icon: Sparkles },
  { to: "/student/verified", label: "Verified skills", icon: BadgeCheck },
  { to: "/student/assessments", label: "Assessments", icon: ClipboardList },
  { to: "/student/practical", label: "Practical tasks", icon: ListTodo },
  { to: "/student/projects", label: "My projects", icon: FolderGit2 },
  { to: "/student/portfolio", label: "Evidence portfolio", icon: FileStack },
  { to: "/student/grow", label: "Skill gap analysis", icon: TrendingUp },
  { to: "/student/learn", label: "What to learn next", icon: ClipboardCheck },
  { to: "/student/reports", label: "My reports", icon: FileText },
  { to: "/student/jobs", label: "Recommended jobs", icon: BriefcaseBusiness },
  { to: "/student/applications", label: "Applications", icon: Inbox },
  { to: "/student/materials", label: "Study materials", icon: BookOpen },
  { to: "/student/practice", label: "Practice tests", icon: ListChecks },
  { to: "/student/profile", label: "Profile", icon: UserRound },
]

function useStudentSummary() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["student-summary", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const since = new Date(Date.now() - 12 * 7 * 86400_000).toISOString()
      const [profile, applications, activity, recent, documents] = await Promise.all([
        supabase.from("student_profiles").select("*").maybeSingle(),
        supabase
          .from("job_applications")
          .select("id, stage, submitted_at, updated_at, jobs(id, title, companies(name))")
          .order("updated_at", { ascending: false }),
        supabase.from("student_activity").select("at, kind").gte("at", since),
        supabase.from("student_activity").select("at, kind, title, ref").order("at", { ascending: false }).limit(8),
        supabase.from("student_documents").select("kind"),
      ])
      for (const r of [profile, applications, activity, recent, documents]) if (r.error) throw new Error(explain(r.error))
      return {
        profile: profile.data,
        applications: applications.data ?? [],
        activity: activity.data ?? [],
        recent: recent.data ?? [],
        hasResume: (documents.data ?? []).some((d) => d.kind === "resume"),
      }
    },
  })
}
type Summary = NonNullable<ReturnType<typeof useStudentSummary>["data"]>

/** Live jobs that list at least one skill the student has claimed. */
function useJobsForSkills(skillIds: string[]) {
  return useQuery({
    queryKey: ["jobs-for-skills", skillIds.slice().sort().join(",")],
    enabled: skillIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("jobs")
        .select("id, title, location, work_mode, published_at, companies(name), job_skills(skill_id, requirement)")
        .eq("status", "confirmed")
        .is("paused_at", null)
        .order("published_at", { ascending: false })
        .limit(50)
      if (error) throw new Error(explain(error))
      const mine = new Set(skillIds)
      return data
        .map((j) => {
          const required = j.job_skills.filter((s) => s.requirement === "required")
          return {
            ...j,
            overlap: j.job_skills.filter((s) => mine.has(s.skill_id)).length,
            requiredHave: required.filter((s) => mine.has(s.skill_id)).length,
            requiredTotal: required.length,
          }
        })
        .filter((j) => j.overlap > 0)
        .sort((a, b) => b.requiredHave - a.requiredHave || b.overlap - a.overlap)
        .slice(0, 4)
    },
  })
}

export function StudentHome() {
  const { account } = useAuth()
  const summary = useStudentSummary()
  const evidence = useEvidence()
  const first = account?.display_name?.split(" ")[0]

  return (
    <>
      <PageHead
        title={first ? `Welcome, ${first}` : "Your overview"}
        intro="Everything here comes from your own records. Nothing is shared until you apply."
      />
      {summary.isLoading || evidence.isLoading ? (
        <Loading rows={4} />
      ) : summary.error || evidence.error ? (
        <LoadError
          error={summary.error ?? evidence.error}
          retry={() => {
            summary.refetch()
            evidence.refetch()
          }}
        />
      ) : (
        <Overview s={summary.data!} e={evidence.data!} />
      )}
    </>
  )
}

const profileFields = ["college", "course", "graduation_year", "location", "target_role", "about", "github_url"] as const

function nextSteps(s: Summary, e: Evidence) {
  const steps: { text: string; to: string; action: string }[] = []
  const filled = s.profile ? profileFields.filter((f) => s.profile?.[f]).length : 0
  if (filled < 4) steps.push({ text: "Fill in your education and the role you're aiming for.", to: "/student/profile", action: "Edit profile" })
  if (e.skills.length === 0) steps.push({ text: "Add the skills you want employers to see.", to: "/student/skills", action: "Add skills" })
  const drafts = e.current.filter((p) => p.status === "draft")
  if (e.current.length === 0) steps.push({ text: "Add a project that shows one of your skills.", to: "/student/projects/new", action: "Add a project" })
  else if (drafts.length) steps.push({ text: `Finish and submit “${drafts[0].title}”. Drafts don't count as evidence.`, to: `/student/projects/${drafts[0].id}`, action: "Open draft" })
  const bare = e.skills.filter((k) => k.stage === "claimed_only")
  if (bare.length && e.current.length) steps.push({ text: `${bare.length} of your skills have no evidence linked, such as ${bare[0].name}.`, to: `/student/skills/${bare[0].skill_id}`, action: "Link evidence" })
  if (!s.hasResume) steps.push({ text: "Upload a resume so you can attach it when you apply.", to: "/student/profile", action: "Add resume" })
  return steps.slice(0, 3)
}

function weekly(activity: Summary["activity"]) {
  const weeks: { start: Date; week: string; count: number }[] = []
  const now = new Date()
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
  for (let i = 11; i >= 0; i--) {
    const start = new Date(monday.getTime() - i * 7 * 86400_000)
    weeks.push({ start, week: start.toLocaleDateString("en-IN", { day: "numeric", month: "short" }), count: 0 })
  }
  for (const a of activity) {
    if (!a.at) continue
    const t = new Date(a.at).getTime()
    for (let i = weeks.length - 1; i >= 0; i--)
      if (t >= weeks[i].start.getTime()) {
        weeks[i].count++
        break
      }
  }
  return weeks.map(({ week, count }) => ({ week, count }))
}

const activityText: Record<string, string> = {
  skill_claimed: "Added skill",
  project_created: "Started project",
  project_submitted: "Submitted project",
  file_uploaded: "Uploaded file",
  document_uploaded: "Uploaded document",
  applied: "Applied to",
  application_under_review: "Application under review:",
  application_shortlisted: "Shortlisted for",
  application_interview: "Interview stage for",
  application_not_selected: "Not selected for",
  application_withdrawn: "Withdrew from",
}
function activityLink(kind: string | null, ref: string | null) {
  if (!kind || !ref) return undefined
  if (kind === "skill_claimed") return `/student/skills/${ref}`
  if (kind.startsWith("project") || kind === "file_uploaded") return `/student/projects/${ref}`
  if (kind.startsWith("appl")) return "/student/applications"
  return "/student/profile"
}

function Overview({ s, e }: { s: Summary; e: Evidence }) {
  const portfolio = usePortfolio()
  const counts = Object.fromEntries(stages.map((st) => [st.id, e.skills.filter((k) => k.stage === st.id).length])) as Record<Stage, number>
  const submitted = e.current.filter((p) => p.status === "submitted").length
  const active = s.applications.filter((a) => !["withdrawn", "not_selected"].includes(a.stage)).length
  const filled = s.profile ? profileFields.filter((f) => s.profile?.[f]).length : 0
  const steps = nextSteps(s, e)
  const jobs = useJobsForSkills(e.skills.map((k) => k.skill_id))

  const levelRows = e.skills
    .slice()
    .sort((a, b) => b.claimed_level - a.claimed_level || a.name.localeCompare(b.name))
    .slice(0, 12)
    .map((k) => ({ name: k.name, claimed: k.claimed_level, demonstrated: k.assessed_level ?? k.evidence_level }))
  const radarRows = e.skills
    .filter((k) => k.assessed_level != null || k.evidence_level != null)
    .map((k) => ({ name: k.name, claimed: k.claimed_level, demonstrated: k.assessed_level ?? k.evidence_level! }))
  const categories = [...new Set(e.skills.map((k) => k.category))].sort()
  const categoryRows = categories.map((c) => {
    const row: Record<string, string | number> = { category: c }
    for (const st of stages) row[st.id] = e.skills.filter((k) => k.category === c && k.stage === st.id).length
    return row
  })
  const weeks = weekly(s.activity)

  return (
    <div className="stack" style={gap(24)}>
      <div className="stats">
        <StatTile to="/student/skills" label="Claimed skills" value={e.skills.length} detail="Self-declared" />
        <StatTile
          to="/student/verified"
          label="Verified skills"
          value={summaryCounts(portfolio.data).verified}
          detail={`${summaryCounts(portfolio.data).review} waiting for review`}
        />
        <StatTile to="/student/projects" label="Projects" value={e.current.length} detail={`${submitted} submitted, ${e.current.length - submitted} draft`} />
        <StatTile to="/student/applications" label="Applications" value={s.applications.length} detail={`${active} in progress`} />
      </div>

      {portfolio.data && (
        <section className="panel stack" style={gap(12)}>
          <div className="panel-head">
            <h2>Verification snapshot</h2>
            <Button asChild size="sm" variant="ghost">
              <Link to="/student/verified">View evidence</Link>
            </Button>
          </div>
          <p className="small muted">
            Levels use explicit rubric rules. Claimed skills stay SELF-DECLARED until evidence supports them.
          </p>
          <div className="chips">
            {portfolio.data.verified
              .filter((v) => v.status !== "not_assessed")
              .slice(0, 8)
              .map((v) => (
                <State key={v.skill_id} tone={statusTone(v.status)}>
                  {v.name}: {statusText(v.status)}
                  {v.level ? ` · L${v.level}` : ""}
                </State>
              ))}
            {portfolio.data.verified.filter((v) => v.status !== "not_assessed").length === 0 && (
              <State tone="plain">No evidence assessed yet</State>
            )}
          </div>
          <div className="row" style={{ ...gap(8), flexWrap: "wrap" }}>
            <Button asChild size="sm" variant="outline">
              <Link to="/student/practical">Practical tasks</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/student/portfolio">Evidence portfolio</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/student/learn">What to learn next</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/student/reports">My reports</Link>
            </Button>
          </div>
          {portfolio.data.recommendations.filter((r) => r.status === "active" || r.status === "in_progress").length > 0 && (
            <div className="list">
              {portfolio.data.recommendations
                .filter((r) => r.status === "active" || r.status === "in_progress")
                .slice(0, 2)
                .map((r) => (
                  <div key={r.id} className="list-item">
                    <div>
                      <strong>{r.skill} · {r.recommended_topic}</strong>
                      <p className="small muted">{r.weakness}</p>
                    </div>
                    <State tone="line">{r.status.replaceAll("_", " ")}</State>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {steps.length > 0 && (
        <section className="panel next-steps">
          <div className="panel-head">
            <h2>What to do next</h2>
            <span className="muted small">Profile {filled} of {profileFields.length} filled in</span>
          </div>
          <ol>
            {steps.map((st) => (
              <li key={st.to + st.action}>
                <span>{st.text}</span>
                <Button asChild size="sm" variant="outline">
                  <Link to={st.to}>{st.action}</Link>
                </Button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>Your skills</h2>
          <Button asChild size="sm" variant="ghost">
            <Link to="/student/skills">All skills</Link>
          </Button>
        </div>
        <div className="chart-grid">
          <ChartFrame
            title="Where each skill stands"
            question="How far has each claimed skill got towards being shown in your work?"
            empty={e.skills.length === 0 && <Empty title="No skills yet">Add skills to see where each one stands.</Empty>}
            table={{ columns: ["Stage", "Skills"], rows: stages.map((st) => [st.label, counts[st.id]]) }}
          >
            <StageDonut counts={counts} />
          </ChartFrame>
          <ChartFrame
            title="Skills by category"
            question="Which areas does your profile cover, and how much of it is backed by evidence?"
            empty={e.skills.length === 0 && <Empty title="No skills yet" />}
            table={{
              columns: ["Category", ...stages.map((st) => st.label)],
              rows: categoryRows.map((r) => [String(r.category), ...stages.map((st) => Number(r[st.id]))]),
            }}
          >
            <CategoryBars rows={categoryRows} />
          </ChartFrame>
        </div>
        <ChartFrame
          title="Claimed and demonstrated level"
          question="The latest graded level is shown when available. Otherwise the chart uses reviewed project evidence."
          empty={e.skills.length === 0 && <Empty title="No skills yet" />}
          legend={
            <ul className="chart-legend">
              <li>
                <span className="key" style={{ background: "#a9b4be" }} aria-hidden /> Claimed by you
              </li>
              <li>
                <span className="key" style={{ background: "#12665f" }} aria-hidden /> Demonstrated
              </li>
            </ul>
          }
          table={{
            columns: ["Skill", "Claimed", "Demonstrated"],
            rows: levelRows.map((r) => [
              r.name,
              `${r.claimed} · ${levelLabel[r.claimed]}`,
              r.demonstrated == null ? "Not yet demonstrated" : `${r.demonstrated} · ${r.demonstrated === 0 ? "Below level 1" : levelLabel[r.demonstrated]}`,
            ]),
          }}
        >
          {radarRows.length === 0 && (
            <p className="chart-note">
              No skill has a demonstrated level yet. It appears once your evidence has been analysed or you complete an
              assessment, so only your claims are drawn for now.
            </p>
          )}
          <LevelBars rows={levelRows} />
          {e.skills.length > 12 && <p className="chart-note">Showing your 12 strongest claims. The table on the Skills page lists all {e.skills.length}.</p>}
        </ChartFrame>
        {radarRows.length >= 3 && (
          <ChartFrame
            title="Skill profile"
            question="The overall shape of your claims against what has been demonstrated, for skills that have both."
            table={{ columns: ["Skill", "Claimed", "Demonstrated"], rows: radarRows.map((r) => [r.name, r.claimed, r.demonstrated]) }}
          >
            <LevelRadar rows={radarRows} />
          </ChartFrame>
        )}
      </section>

      <div className="grid-2">
        <section className="panel">
          <ChartFrame
            title="Your activity"
            question="How much have you added each week over the last 12 weeks?"
            empty={weeks.every((w) => w.count === 0) && <Empty title="Nothing recorded in the last 12 weeks" />}
            table={{ columns: ["Week starting", "Actions"], rows: weeks.map((w) => [w.week, w.count]) }}
          >
            <WeeklyBars rows={weeks} />
          </ChartFrame>
          <AssessmentSummary />
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>Recent activity</h2>
          </div>
          {s.recent.length === 0 ? (
            <Empty title="Nothing yet" />
          ) : (
            <ol className="timeline">
              {s.recent.map((a, i) => {
                const to = activityLink(a.kind, a.ref)
                return (
                  <li key={i}>
                    <span>
                      {activityText[a.kind ?? ""] ?? a.kind}{" "}
                      {to ? (
                        <Link className="text-link" to={to}>
                          {a.title}
                        </Link>
                      ) : (
                        a.title
                      )}
                    </span>
                    <p className="muted small">{dateTime(a.at)}</p>
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      </div>

      <div className="grid-2">
        <section className="panel">
          <div className="panel-head">
            <h2>Jobs that use your skills</h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/jobs">All jobs</Link>
            </Button>
            <p>Live jobs from verified employers that list at least one skill you've claimed.</p>
          </div>
          {e.skills.length === 0 ? (
            <Empty title="Add skills to see matching jobs" />
          ) : jobs.isLoading ? (
            <Loading rows={2} />
          ) : jobs.error ? (
            <LoadError error={jobs.error} />
          ) : jobs.data!.length === 0 ? (
            <Empty title="No live job lists your skills yet">New jobs appear here as employers publish them.</Empty>
          ) : (
            <div className="list">
              {jobs.data!.map((j) => (
                <div key={j.id} className="list-item">
                  <div>
                    <Link className="table-title" to={`/jobs/${j.id}`}>
                      {j.title}
                    </Link>
                    <p className="muted small">
                      {j.companies?.name}, {j.location}, {workMode[j.work_mode]}
                    </p>
                  </div>
                  <span className="small">
                    {j.requiredTotal ? `${j.requiredHave} of ${j.requiredTotal} required skills claimed` : `${j.overlap} of your skills listed`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>Applications</h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/student/applications">All applications</Link>
            </Button>
          </div>
          {s.applications.length === 0 ? (
            <Empty title="You haven't applied to any jobs yet">The stage of each application shows here.</Empty>
          ) : (
            <div className="list">
              {s.applications.slice(0, 4).map((a) => (
                <div key={a.id} className="list-item">
                  <div>
                    <strong>{a.jobs?.title}</strong>
                    <p className="muted small">
                      {a.jobs?.companies?.name}, applied {date(a.submitted_at)}
                    </p>
                  </div>
                  <State tone={a.stage === "shortlisted" || a.stage === "interview" ? "teal" : "line"}>{stageLabel[a.stage]}</State>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export function StudentApplications() {
  const { session } = useAuth()
  const qc = useQueryClient()
  const apps = useQuery({
    queryKey: ["student-applications", session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("job_applications")
        .select("id, stage, stage_reason, cover_note, submitted_at, updated_at, shared, jobs(id, title, location, status, companies(name)), application_events(id, stage, reason, at)")
        .order("updated_at", { ascending: false })
      if (error) throw new Error(explain(error))
      return data
    },
  })
  const withdraw = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("job_applications").update({ stage: "withdrawn" }).eq("id", id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["student-applications"] })
      qc.invalidateQueries({ queryKey: ["student-summary"] })
    },
  })

  return (
    <>
      <PageHead title="Applications" intro="Each application keeps a copy of what you shared when you applied." />
      {apps.isLoading ? (
        <Loading rows={3} />
      ) : apps.error ? (
        <LoadError error={apps.error} retry={() => apps.refetch()} />
      ) : apps.data!.length === 0 ? (
        <section className="panel">
          <Empty title="No applications yet" action={<Button asChild><Link to="/student/jobs">Browse the job market</Link></Button>}>
            Apply from any job page. You choose which submitted projects to share.
          </Empty>
        </section>
      ) : (
        <div className="stack" style={gap(16)}>
          {withdraw.error && <Notice tone="error">{withdraw.error.message}</Notice>}
          {apps.data!.map((a) => {
            const shared = a.shared as { projects?: { title?: string }[]; skills?: unknown[] } | null
            const closed = ["withdrawn", "not_selected"].includes(a.stage)
            return (
              <article key={a.id} className="panel">
                <div className="panel-head">
                  <div>
                    <h2>
                      <Link className="text-link" to={`/jobs/${a.jobs?.id}`}>
                        {a.jobs?.title}
                      </Link>
                    </h2>
                    <p className="muted small">
                      {a.jobs?.companies?.name}, {a.jobs?.location}
                      {a.jobs?.status !== "confirmed" && ", job no longer open"}
                    </p>
                  </div>
                  <State tone={a.stage === "shortlisted" || a.stage === "interview" ? "teal" : "line"}>{stageLabel[a.stage]}</State>
                </div>
                <div className="grid-2">
                  <ol className="timeline">
                    {a.application_events
                      .slice()
                      .sort((x, y) => y.at.localeCompare(x.at))
                      .map((ev) => (
                        <li key={ev.id}>
                          <strong>{stageLabel[ev.stage]}</strong>
                          {ev.reason && <p className="small">{ev.reason}</p>}
                          <p className="muted small">{dateTime(ev.at)}</p>
                        </li>
                      ))}
                  </ol>
                  <div className="stack small" style={gap(8)}>
                    <p>
                      <FileStack size={14} aria-hidden /> Shared: {shared?.projects?.length ?? 0} project(s), {shared?.skills?.length ?? 0} skill(s)
                    </p>
                    {!closed && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={withdraw.isPending}
                        onClick={() => {
                          if (window.confirm(`Withdraw your application for ${a.jobs?.title}? You can't undo this.`)) withdraw.mutate(a.id)
                        }}
                      >
                        Withdraw application
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
