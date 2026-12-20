import { useQuery } from "@tanstack/react-query"
import { explain, supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/auth"

/**
 * Where a claimed skill stands. Exactly one stage per skill, so the stages can
 * be counted and charted as parts of a whole. The stored labels can coexist
 * (a skill can be assessed and still lack project evidence); the stage is the
 * furthest point reached, and the labels are always shown beside it.
 */
export type Stage = "assessed" | "evidence_supported" | "insufficient" | "awaiting_review" | "claimed_only"

export const stages: { id: Stage; label: string; hint: string; color: string }[] = [
  {
    id: "claimed_only",
    label: "Claimed only",
    hint: "No evidence linked yet.",
    color: "#72B6AB",
  },
  {
    id: "awaiting_review",
    label: "Evidence awaiting analysis",
    hint: "A submitted project or certificate is linked. It hasn't been analysed yet.",
    color: "#3F968A",
  },
  {
    id: "evidence_supported",
    label: "Evidence-supported",
    hint: "Analysis found the skill used in your work.",
    color: "#1A7268",
  },
  {
    id: "assessed",
    label: "Assessed",
    hint: "You completed an assessment for this skill.",
    color: "#0E4F49",
  },
  {
    id: "insufficient",
    label: "Insufficient evidence",
    hint: "The evidence couldn't establish a level. This is not a failing result.",
    color: "#B4BDC6",
  },
]
export const stageById = Object.fromEntries(stages.map((s) => [s.id, s])) as Record<Stage, (typeof stages)[number]>

export function stageOf(labels: string[], hasEvidence: boolean): Stage {
  if (labels.includes("assessed")) return "assessed"
  if (labels.includes("evidence_supported")) return "evidence_supported"
  if (labels.includes("insufficient_evidence")) return "insufficient"
  return hasEvidence ? "awaiting_review" : "claimed_only"
}

export type LibrarySkill = {
  id: string
  name: string
  category: string
  code: string | null
}

export function useSkillLibrary() {
  return useQuery({
    queryKey: ["skill-library"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const [skills, categories, aliases] = await Promise.all([
        supabase.from("skills").select("id, name, category, code").eq("status", "active").order("name"),
        supabase.from("skill_categories").select("name, description, sort_order").order("sort_order"),
        supabase.from("skill_aliases").select("skill_id, alias"),
      ])
      for (const r of [skills, categories, aliases]) if (r.error) throw new Error(explain(r.error))
      const aliasMap = new Map<string, string[]>()
      for (const a of aliases.data ?? []) aliasMap.set(a.skill_id, [...(aliasMap.get(a.skill_id) ?? []), a.alias])
      return {
        skills: (skills.data ?? []),
        categories: categories.data ?? [],
        aliases: aliasMap,
      }
    },
  })
}

/** Everything about the signed-in student's skills, projects and documents. */
export function useEvidence() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["evidence", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const [claims, projects, links, files, documents] = await Promise.all([
        supabase
          .from("student_skills")
          .select("student_id, skill_id, claimed_level, claimed_at, evidence_level, assessed_level, state_labels, years_experience, experience_note, updated_at, skills(name, category)")
          .order("claimed_at"),
        supabase
          .from("projects")
          .select("id, title, status, version, previous_version_id, submitted_at, updated_at, created_at, analysis_status, technologies")
          .order("updated_at", { ascending: false }),
        supabase.from("project_skills").select("project_id, skill_id"),
        supabase.from("project_files").select("id, project_id, bytes"),
        supabase.from("student_documents").select("id, kind, title, skill_id, created_at"),
      ])
      for (const r of [claims, projects, links, files, documents]) if (r.error) throw new Error(explain(r.error))
      const allProjects = projects.data ?? []
      const superseded = new Set(allProjects.map((p) => p.previous_version_id).filter(Boolean))
      const current = allProjects.filter((p) => !superseded.has(p.id))
      const submittedIds = new Set(allProjects.filter((p) => p.status === "submitted").map((p) => p.id))
      const projectLinks = links.data ?? []
      const docs = documents.data ?? []

      const skills = (claims.data ?? []).map((c) => {
        const projectIds = projectLinks.filter((l) => l.skill_id === c.skill_id).map((l) => l.project_id)
        const submittedProjects = projectIds.filter((id) => submittedIds.has(id))
        const certificates = docs.filter((d) => d.kind === "certificate" && d.skill_id === c.skill_id)
        const hasEvidence = submittedProjects.length > 0 || certificates.length > 0
        return {
          ...c,
          name: c.skills?.name ?? "Unknown skill",
          category: c.skills?.category ?? "Other",
          projectIds,
          submittedProjects,
          certificates,
          stage: stageOf(c.state_labels, hasEvidence),
        }
      })
      return { skills, projects: allProjects, current, links: projectLinks, files: files.data ?? [], documents: docs }
    },
  })
}

export type Evidence = NonNullable<ReturnType<typeof useEvidence>["data"]>
export type ClaimedSkill = Evidence["skills"][number]
