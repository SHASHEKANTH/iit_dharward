import { supabase } from "@/lib/supabase"
import { bytes } from "@/lib/format"

/** Allowed evidence types. The database and the storage bucket check the same lists. */
export const projectFileRule = {
  bucket: "project-files",
  maxBytes: 25 * 1024 * 1024,
  extensions:
    "pdf doc docx ppt pptx xls xlsx odt txt md csv json yml yaml xml png jpg jpeg webp gif svg zip py ipynb js jsx ts tsx java c h cpp hpp cs go rs rb php kt swift sql html css scss sh r mp4 webm mov".split(
      " ",
    ),
  describe: "PDF, Office documents, images, source code, a short video or a .zip, up to 25 MB each",
}
export const documentFileRule = {
  bucket: "student-documents",
  maxBytes: 10 * 1024 * 1024,
  extensions: ["pdf", "doc", "docx", "png", "jpg", "jpeg", "webp"],
  describe: "PDF, Word or an image, up to 10 MB",
}
type Rule = typeof projectFileRule

const mimeByExtension: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  ipynb: "application/json",
  xml: "application/xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  zip: "application/zip",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
}

export const extensionOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? ""

/**
 * Source code, HTML and SVG are stored as text/plain, so a browser never runs
 * anything from an uploaded file.
 */
export const mimeFor = (name: string) => mimeByExtension[extensionOf(name)] ?? "text/plain"

export function checkFile(file: File, rule: Rule) {
  const ext = extensionOf(file.name)
  if (!rule.extensions.includes(ext)) return `${file.name}: .${ext || "?"} files can't be added. Allowed: ${rule.describe}.`
  if (file.size === 0) return `${file.name} is empty.`
  if (file.size > rule.maxBytes) return `${file.name} is ${bytes(file.size)}. The limit is ${bytes(rule.maxBytes)}.`
  if (file.name.length > 200) return `${file.name.slice(0, 40)}… has a name longer than 200 characters.`
  return null
}

/** A storage key the database accepts: <user>/<folder>/<random>-<safe name>. */
export function storageKey(userId: string, folder: string, name: string) {
  const ext = extensionOf(name)
  const base = name
    .slice(0, name.length - ext.length - 1)
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
  return `${userId}/${folder}/${crypto.randomUUID().slice(0, 8)}-${base || "file"}.${ext}`
}

export async function upload(bucket: string, key: string, file: File) {
  const { error } = await supabase.storage.from(bucket).upload(key, file, {
    contentType: mimeFor(file.name),
    upsert: false,
  })
  if (error) throw new Error(`${file.name} couldn't be uploaded: ${error.message}`)
}

const viewable = new Set(["pdf", "png", "jpg", "jpeg", "webp", "gif"])

/**
 * Opens a private file through a link that works for 60 seconds. PDFs and
 * images open in a new tab; everything else downloads.
 */
export async function openPrivateFile(bucket: string, key: string, name: string) {
  const view = viewable.has(extensionOf(name))
  const tab = view ? window.open("about:blank", "_blank") : null
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(key, 60, view ? undefined : { download: name })
  if (error || !data) {
    tab?.close()
    throw new Error(error?.message ?? "The file couldn't be opened.")
  }
  if (tab) {
    tab.opener = null
    tab.location.href = data.signedUrl
  } else {
    window.location.assign(data.signedUrl)
  }
}
