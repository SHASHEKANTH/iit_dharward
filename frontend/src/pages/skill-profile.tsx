import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth"
import { date, levelLabel } from "@/lib/format"
import {
  importanceLabel,
  importanceOrder,
  nextAction,
  requirementOutcome,
  requirementState,
  stateLabel,
  type Importance,
  type RequirementInput,
} from "@/lib/roles"
import { explain, supabase } from "@/lib/supabase"
import { Empty, gap, LoadError, Loading, Notice, PageHead, State } from "@/ui"

/* The student's evidence-based skill profile against their target role.
   Only graded assessment results count as a demonstrated level. Claims and
   project evidence are shown beside them, never in their place. There is no
   overall score: the summary is a count of requirements met, below and
   not yet measured. */

const levelText = (n: number) => (n === 0 ? "Below level 1" : `${n} · ${levelLabel[n]}`)

type Exam = { id: string; title: string; available: boolean; reason: string | null; skills: { id: string; name: string }[] }

function useSkillProfile() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["skill-profile", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const [profile, claims, goals, exams] = await Promise.all([
        supabase
          .from("student_profiles")
          .select(
            "target_role_id, career_roles(id, name, description, status, role_skills(skill_id, required_level, importance, criteria, skills(name, category, description)))",
          )
          .single(),
        supabase
          .from("student_skills")
          .select("skill_id, claimed_level, evidence_level, assessed_level, assessed_at, state_labels, skills(name, category)"),
        supabase.from("student_goal_skills").select("skill_id, skills(name, category, description)"),
        supabase.rpc("student_assessment_catalog"),
      ])
      for (const r of [profile, claims, goals]) if (r.error) throw new Error(explain(r.error))
      return {
        role: profile.data!.career_roles,
        claims: claims.data ?? [],
        goals: goals.data ?? [],
        // The catalogue is optional context; the profile still works without it.
        exams: exams.error ? null : ((exams.data ?? []) as unknown as Exam[]),
        examsError: exams.error ? explain(exams.error) : null,
      }
    },
  })
}

type Row = RequirementInput & {
  skillId: string
  name: string
  category: string
  description: string | null
  importance: Importance | null
  criteria: string | null
  assessedAt: string | null
  exams: Exam[]
}

export function SkillProfile() {
  const data = useSkillProfile()
  return (
    <>
      <PageHead
        title="My skill profile"
        intro="What your results show for each skill your target role needs. Only graded assessments set a level."
      />
      {data.isLoading ? (
        <Loading rows={5} />
      ) : data.error ? (
        <LoadError error={data.error} retry={() => data.refetch()} />
      ) : (
        <ProfileBody d={data.data!} />
      )}
    </>
  )
}

function ProfileBody({ d }: { d: NonNullable<ReturnType<typeof useSkillProfile>["data"]> }) {
  const claim = new Map(d.claims.map((c) => [c.skill_id, c]))
  const examsFor = (skill: string) => (d.exams ?? []).filter((e) => e.skills.some((s) => s.id === skill))
  const rowFor = (
    skillId: string,
    info: { name: string; category: string; description?: string | null } | null,
    required: number,
    importance: Importance | null,
    criteria: string | null,
  ): Row => {
    const c = claim.get(skillId)
    return {
      skillId,
      name: info?.name ?? c?.skills?.name ?? "Skill",
      category: info?.category ?? c?.skills?.category ?? "",
      description: info?.description ?? null,
      importance,
      criteria,
      required,
      claimed: c?.claimed_level ?? null,
      evidence: c?.evidence_level ?? null,
      assessed: c?.assessed_level ?? null,
      assessedAt: c?.assessed_at ?? null,
      labels: c?.state_labels ?? [],
      exams: examsFor(skillId),
    }
  }

  const role = d.role
  const required: Row[] = (role?.role_skills ?? [])
    .map((s) => rowFor(s.skill_id, s.skills, s.required_level, s.importance as Importance, s.criteria))
    .sort(
      (a, b) =>
        importanceOrder[a.importance!] - importanceOrder[b.importance!] ||
        outcomeRank(a) - outcomeRank(b) ||
        a.name.localeCompare(b.name),
    )
  const inRole = new Set(required.map((r) => r.skillId))
  const goals = d.goals
    .filter((g) => !inRole.has(g.skill_id))
    .map((g) => rowFor(g.skill_id, g.skills, 0, null, null))
  const shown = new Set([...inRole, ...goals.map((g) => g.skillId)])
  const others = d.claims
    .filter((c) => !shown.has(c.skill_id))
    .map((c) => rowFor(c.skill_id, c.skills, 0, null, null))
    .sort((a, b) => (b.assessed ?? -1) - (a.assessed ?? -1) || a.name.localeCompare(b.name))

  const met = required.filter((r) => requirementOutcome(r) === "met").length
  const below = required.filter((r) => requirementOutcome(r) === "below").length
  const unknown = required.length - met - below
  const recommended = (d.exams ?? []).filter((e) =>
    e.skills.some((s) => required.some((r) => r.skillId === s.id && requirementOutcome(r) !== "met")),
  )

  return (
    <div className="stack" style={gap(20)}>
      {!role ? (
        <section className="panel">
          <Empty
            title="Choose a career role first"
            action={
              <Button asChild>
                <Link to="/student/profile">Choose a role in your profile</Link>
              </Button>
            }
          >
            Your skill profile compares your results with the skills a role needs. Pick the role you're aiming for.
          </Empty>
        </section>
      ) : (
        <section className="panel stack" style={gap(16)} aria-labelledby="target-role">
          <div className="panel-head">
            <div>
              <h2 id="target-role">{role.name}</h2>
              {role.description && <p className="muted">{role.description}</p>}
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/student/profile">Change role</Link>
            </Button>
          </div>
          {role.status === "retired" && (
            <Notice>HI Skill no longer offers this role. Your results still show below. You can choose another role.</Notice>
          )}
          {required.length > 0 && (
            <p className="role-summary">
              Of {required.length} required {required.length === 1 ? "skill" : "skills"}: <strong>{met} met</strong>,{" "}
              <strong>{below} below the required level</strong>, <strong>{unknown} not yet measured</strong>.
            </p>
          )}
          {unknown === required.length && required.length > 0 && (
            <Notice>
              Nothing is measured yet. Claiming a skill doesn't count as evidence. Take a graded assessment to get a level.
            </Notice>
          )}
          <RequirementTable rows={required} showRequired />
        </section>
      )}

      {d.examsError ? (
        <Notice tone="error" title="Assessments couldn't load">
          <p>{d.examsError}</p>
        </Notice>
      ) : (
        role && (
          <section className="panel stack" style={gap(12)} aria-labelledby="recommended-exams">
            <div className="panel-head">
              <h2 id="recommended-exams">Recommended assessments</h2>
              <p>Graded assessments that cover required skills you haven't met yet.</p>
            </div>
            {recommended.length === 0 ? (
              <Empty title="No matching assessments are open">
                HI Skill hasn't published a graded assessment for these skills yet. You can still practise.
              </Empty>
            ) : (
              <ul className="plain-list">
                {recommended.map((e) => (
                  <li key={e.id} className="spread">
                    <div>
                      <strong>{e.title}</strong>
                      <p className="muted small" style={{ margin: 0 }}>
                        Covers {e.skills.map((s) => s.name).join(", ")}
                      </p>
                    </div>
                    <Button asChild size="sm" variant={e.available ? "default" : "outline"}>
                      <Link to="/student/assessments">{e.available ? "Take assessment" : "View"}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      )}

      {goals.length > 0 && (
        <section className="panel stack" style={gap(12)} aria-labelledby="goal-heading">
          <div className="panel-head">
            <h2 id="goal-heading">Skills you want to develop</h2>
            <p>Your own learning goals, outside your target role.</p>
          </div>
          <RequirementTable rows={goals} />
        </section>
      )}

      {others.length > 0 && (
        <section className="panel stack" style={gap(12)} aria-labelledby="other-heading">
          <div className="panel-head">
            <h2 id="other-heading">Your other skills</h2>
            <p>Skills you've added that your target role doesn't list.</p>
          </div>
          <RequirementTable rows={others} />
        </section>
      )}

      <LevelRules />
    </div>
  )
}

function outcomeRank(r: Row) {
  const o = requirementOutcome(r)
  return o === "below" ? 0 : o === "unknown" ? 1 : 2
}

function RequirementTable({ rows, showRequired }: { rows: Row[]; showRequired?: boolean }) {
  if (rows.length === 0) return <Empty title="This role lists no skills yet" />
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Skill</th>
          {showRequired && <th>Required</th>}
          <th>Your result</th>
          <th>Next step</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const state = requirementState(r)
          const outcome = requirementOutcome(r)
          return (
            <tr key={r.skillId}>
              <td>
                <span className="table-title">{r.name}</span>
                {r.importance && (
                  <p className="small" style={{ margin: 0 }}>
                    <State tone={r.importance === "essential" ? "teal" : "line"}>{importanceLabel[r.importance]}</State>
                  </p>
                )}
                {r.description && <p className="muted small">{r.description}</p>}
                {r.criteria && <p className="muted small">Checked: {r.criteria}</p>}
              </td>
              {showRequired && <td data-label="Required">{levelText(r.required)}</td>}
              <td data-label="Your result">
                <div className="stack" style={gap(4)}>
                  {state === "assessed" ? (
                    <span>
                      <strong>{levelText(r.assessed!)}</strong>
                      {r.assessedAt && <span className="muted small"> on {date(r.assessedAt)}</span>}
                    </span>
                  ) : (
                    <State tone="plain">{stateLabel[state]}</State>
                  )}
                  {showRequired && outcome === "met" && <State tone="teal">Meets the requirement</State>}
                  {showRequired && outcome === "below" && (
                    <State tone="line">
                      {r.required - r.assessed!} {r.required - r.assessed! === 1 ? "level" : "levels"} below
                    </State>
                  )}
                  {r.claimed != null && <span className="muted small">You claimed {levelText(r.claimed)}</span>}
                  {state === "evidence" && (
                    <span className="muted small">Project evidence suggests {levelText(r.evidence!)}. Not a graded result.</span>
                  )}
                </div>
              </td>
              <td data-label="Next step">
                <div className="stack" style={gap(6)}>
                  <span className="small">
                    {showRequired
                      ? nextAction(r, r.exams.some((e) => e.available))
                      : r.claimed == null
                        ? "Add it to your skills to track it."
                        : r.assessed == null
                          ? "Take an assessment to measure it."
                          : "Keep practising."}
                  </span>
                  {r.claimed == null ? (
                    <Link className="text-link small" to="/student/skills">
                      Add to my skills
                    </Link>
                  ) : (
                    r.exams.length > 0 && (
                      <Link className="text-link small" to="/student/assessments">
                        See assessments
                      </Link>
                    )
                  )}
                </div>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/* The rules that decide a level, stated plainly. These match app.finish_attempt
   and app.recompute_skill in the database. */
function LevelRules() {
  return (
    <section className="panel stack" style={gap(12)} aria-labelledby="level-rules">
      <div className="panel-head">
        <h2 id="level-rules">How levels are decided</h2>
      </div>
      <ul className="rules">
        <li>
          <strong>Only graded assessments set a level.</strong> Practice tests, your own claims and project evidence never
          set it.
        </li>
        <li>
          <strong>Enough questions are needed.</strong> A skill gets a level only when you answered at least the minimum
          number of its questions in one graded attempt (usually 4). Otherwise it stays "not yet measured".
        </li>
        <li>
          <strong>Your score on that skill's questions sets the level.</strong> The usual bands are shown before you
          start each assessment:
          <table className="table compact" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>Score on the skill's questions</th>
                <th>Level</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Below 40%</td><td>Below level 1</td></tr>
              <tr><td>40% or more</td><td>1 · {levelLabel[1]}</td></tr>
              <tr><td>60% or more</td><td>2 · {levelLabel[2]}</td></tr>
              <tr><td>75% or more</td><td>3 · {levelLabel[3]}</td></tr>
              <tr><td>90% or more</td><td>4 · {levelLabel[4]}</td></tr>
            </tbody>
          </table>
        </li>
        <li>
          <strong>Your latest graded result counts.</strong> Retakes open after the waiting period shown on each assessment.
        </li>
        <li>
          <strong>A requirement is met</strong> when your graded level is at or above the level the role needs. Without a
          graded result, it is "not yet measured", never assumed.
        </li>
        <li>
          <strong>Language never changes a score.</strong> A correct answer in Kannada or Hindi earns the same marks.
        </li>
      </ul>
    </section>
  )
}
