import { useId, type ReactNode, type ComponentProps } from "react"
import { ArrowRight, CheckCircle2, Info, LockKeyhole } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Empty, EmptyTitle, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog"
import { useDemo } from "./demo"
import { type DemoState } from "./data"

export function Logo() {
  return (
    <a href="#/" className="brand" aria-label="HI Skill home">
      <img alt="" src="/mark.svg" width="44" height="30" />
      HI Skill
    </a>
  )
}
export function Action({
  to,
  children,
  outline = false,
  arrow = false,
  large = false,
}: {
  to: string
  children: ReactNode
  outline?: boolean
  arrow?: boolean
  large?: boolean
}) {
  return (
    <Button asChild variant={outline ? "outline" : "default"} size={large ? "lg" : "default"}>
      <a href={"#/" + to}>
        {children}
        {arrow && <ArrowRight data-icon="inline-end" />}
      </a>
    </Button>
  )
}
export function TextField({
  label,
  hint,
  ...props
}: ComponentProps<typeof Input> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} {...props} />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}
export function Area({ label, ...props }: ComponentProps<typeof Textarea> & { label: string }) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea rows={4} id={id} {...props} />
    </Field>
  )
}
export function Choice({
  label,
  items,
  ...props
}: ComponentProps<typeof NativeSelect> & { label: string; items: string[] }) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} {...props}>
        {items.map((item) => (
          <NativeSelectOption key={item}>{item}</NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}
export function Language() {
  const { state, update } = useDemo()
  return (
    <NativeSelect
      aria-label="Assessment language"
      title="Assessment language"
      value={state.language}
      onChange={(e) => update({ language: e.target.value as DemoState["language"] })}
    >
      <NativeSelectOption value="en">English</NativeSelectOption>
      <NativeSelectOption value="hi">हिन्दी</NativeSelectOption>
      <NativeSelectOption value="kn">ಕನ್ನಡ</NativeSelectOption>
    </NativeSelect>
  )
}
export function Intro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="intro">
      <h1>{title}</h1>
      {children && <div className="subtitle">{children}</div>}
    </header>
  )
}
export function Note({
  title,
  children,
  success = false,
}: {
  title: string
  children?: ReactNode
  success?: boolean
}) {
  const Icon = success ? CheckCircle2 : Info
  return (
    <Alert role={success ? "status" : "note"}>
      <Icon />
      <AlertTitle>{title}</AlertTitle>
      {children && <AlertDescription>{children}</AlertDescription>}
    </Alert>
  )
}
export function None({
  title,
  children,
  action,
}: {
  title: string
  children: string
  action?: ReactNode
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
      {action}
    </Empty>
  )
}
export function Reveal({
  trigger,
  title,
  description,
  children,
}: {
  trigger: ReactNode
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
export function LocalNotice() {
  return (
    <p className="small subtle flex gap-2 items-start">
      <LockKeyhole size={17} className="mt-0.5 shrink-0" />
      Local demo only. Use fictional details. Nothing is sent to an employer or external service.
    </p>
  )
}
