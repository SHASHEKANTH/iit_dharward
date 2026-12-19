import { useEffect, useId, type ComponentProps, type CSSProperties, type ReactNode } from "react"
import { Link } from "react-router"
import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"

export function Logo({ to = "/" }: { to?: string }) {
  return (
    <Link to={to} className="brand" aria-label="HI Skill home">
      <img alt="" src="/mark.svg" width="30" height="21" />
      HI Skill
    </Link>
  )
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | HI Skill` : "HI Skill: prove your skills"
  }, [title])
}

type FieldProps = {
  label: string
  hint?: ReactNode
  error?: string
  optional?: boolean
  className?: string
}

function FieldShell({
  id,
  label,
  hint,
  error,
  optional,
  className,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className={"field " + (className ?? "")}>
      <label className="field-label" htmlFor={id}>
        {label} {optional && <span className="optional">(optional)</span>}
      </label>
      {hint && (
        <p className="field-hint" id={id + "-hint"}>
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p className="field-error" id={id + "-error"}>
          <AlertCircle size={16} aria-hidden /> {error}
        </p>
      )}
    </div>
  )
}

function describedBy(id: string, hint?: ReactNode, error?: string) {
  return [hint ? id + "-hint" : "", error ? id + "-error" : ""].filter(Boolean).join(" ") || undefined
}

export function TextField({
  label,
  hint,
  error,
  optional,
  className,
  ...props
}: FieldProps & ComponentProps<"input">) {
  const id = useId()
  return (
    <FieldShell {...{ id, label, hint, error, optional, className }}>
      <input
        id={id}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        required={!optional && props.type !== "checkbox" ? props.required : undefined}
        {...props}
      />
    </FieldShell>
  )
}

export function TextArea({
  label,
  hint,
  error,
  optional,
  className,
  ...props
}: FieldProps & ComponentProps<"textarea">) {
  const id = useId()
  return (
    <FieldShell {...{ id, label, hint, error, optional, className }}>
      <textarea
        id={id}
        className="textarea"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      />
    </FieldShell>
  )
}

export function SelectField({
  label,
  hint,
  error,
  optional,
  className,
  options,
  ...props
}: FieldProps & ComponentProps<"select"> & { options: [string, string][] }) {
  const id = useId()
  return (
    <FieldShell {...{ id, label, hint, error, optional, className }}>
      <select id={id} className="select" aria-describedby={describedBy(id, hint, error)} {...props}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </FieldShell>
  )
}

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "error" | "success"
  title?: string
  children?: ReactNode
}) {
  const Icon = tone === "error" ? AlertCircle : tone === "success" ? CheckCircle2 : Info
  return (
    <div className="notice" data-tone={tone} role={tone === "error" ? "alert" : "status"}>
      <Icon size={18} aria-hidden />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  )
}

export function Submit({
  pending,
  children,
  ...props
}: ComponentProps<typeof Button> & { pending?: boolean }) {
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {children}
    </Button>
  )
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: 56 }} />
      ))}
    </div>
  )
}

export function LoadError({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <Notice tone="error" title="This couldn't load">
      <p>{error instanceof Error ? error.message : String(error)}</p>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry} style={{ marginTop: 10 }}>
          Try again
        </Button>
      )}
    </Notice>
  )
}

export function State({
  tone,
  children,
}: {
  tone?: "teal" | "line" | "plain"
  children: ReactNode
}) {
  return (
    <span className="state" data-tone={tone}>
      {children}
    </span>
  )
}

/** The skill-state labels approved in Part 1. Never "verified". */
export function SkillLabels({ labels }: { labels: string[] }) {
  const text: Record<string, [string, "teal" | "line" | "plain"]> = {
    claimed: ["Claimed", "line"],
    evidence_supported: ["Evidence-supported", "teal"],
    assessed: ["Assessed", "teal"],
    insufficient_evidence: ["Insufficient evidence", "plain"],
  }
  return (
    <span className="chips">
      {labels.map((label) => {
        const [name, tone] = text[label] ?? [label, "plain"]
        return (
          <State key={label} tone={tone}>
            {name}
          </State>
        )
      })}
    </span>
  )
}

export function PageHead({
  title,
  intro,
  actions,
  back,
}: {
  title: string
  intro?: ReactNode
  actions?: ReactNode
  back?: { to: string; label: string }
}) {
  useTitle(title)
  return (
    <header className="page-head">
      <div>
        {back && (
          <Link className="crumb" to={back.to}>
            ‹ {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  )
}

export function initials(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?"
}

/** Sets the spacing of a .stack or .row container. */
export const gap = (px: number) => ({ "--gap": `${px}px` }) as CSSProperties
