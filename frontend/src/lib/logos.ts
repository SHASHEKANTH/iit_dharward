import { useQuery } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import { checkLogo, logoTypes } from "@/lib/jobs"

/**
 * Company logos live in the private "company-logos" bucket. Signed links
 * last an hour; storage rules decide who may get one (anyone for a verified
 * company, the employer for their own, admins for all).
 */
export function useLogoUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["company-logo", path],
    enabled: Boolean(path),
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("company-logos").createSignedUrl(path!, 3600)
      if (error) return null
      return data.signedUrl
    },
  })
}

export async function uploadLogo(companyId: string, file: File, previous: string | null) {
  const problem = checkLogo(file)
  if (problem) throw new Error(problem)
  const path = `${companyId}/logo.${logoTypes[file.type]}`
  const upload = await supabase.storage.from("company-logos").upload(path, file, {
    upsert: true, contentType: file.type, cacheControl: "3600",
  })
  if (upload.error) throw new Error("The logo couldn't be uploaded. Try again, or use a smaller image.")
  const { error } = await supabase.from("companies").update({ logo_path: path }).eq("id", companyId)
  if (error) throw new Error("The logo was uploaded but couldn't be saved to your profile. Try again.")
  if (previous && previous !== path) await supabase.storage.from("company-logos").remove([previous])
  return path
}

export async function removeLogo(companyId: string, path: string) {
  const { error } = await supabase.from("companies").update({ logo_path: null }).eq("id", companyId)
  if (error) throw new Error("The logo couldn't be removed. Try again.")
  await supabase.storage.from("company-logos").remove([path])
}
