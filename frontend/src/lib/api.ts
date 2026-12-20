import { API_URL, supabase } from "./supabase"

/** Calls the HI Skill FastAPI backend with the signed-in person's access token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  let response: Response
  try {
    response = await fetch(API_URL + path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new Error(
      "The HI Skill API isn't running. Start it from the backend folder, then try again.",
    )
  }
  if (response.ok && response.headers.get("content-type")?.includes("application/pdf"))
    return await response.blob() as T
  const body = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body ? body.detail : null
    throw new Error(typeof detail === "string" ? detail : `Request failed (${response.status}).`)
  }
  if (body === null && response.status !== 204) throw new Error("The server returned no data.")
  return body as T
}
