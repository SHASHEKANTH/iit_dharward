import { useQuery } from "@tanstack/react-query"
import { explain, supabase } from "@/lib/supabase"

export type Importance = "essential" | "important" | "useful"

export const importanceLabel: Record<Importance, string> = {
  essential: "Essential",
  important: "Important",
  useful: "Useful",
}

export const importanceOrder: Record<Importance, number> = { essential: 0, important: 1, useful: 2 }

export const roleStatusLabel: Record<string, string> = {
  draft: "Draft",
  published: "Published",
  retired: "Retired",
}

export const educationLevels: [string, string][] = [
  ["", "Not set"],
  ["school", "School (10th or 12th)"],
  ["diploma", "Diploma"],
  ["undergraduate", "Undergraduate degree"],
  ["postgraduate", "Postgraduate degree"],
  ["doctorate", "Doctorate"],
  ["other", "Other"],
]

/** Published roles, for the student's target role picker. */
export function usePublishedRoles() {
  return useQuery({
    queryKey: ["career-roles", "published"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_roles")
        .select("id, name, description")
        .eq("status", "published")
        .order("name")
      if (error) throw new Error(explain(error))
      return data
    },
  })
}

export * from "./requirements"
