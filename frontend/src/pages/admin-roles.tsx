import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { levelLabel } from "@/lib/format"
import { importanceLabel, importanceOrder, roleStatusLabel, type Importance } from "@/lib/roles"
import { useSkillLibrary } from "@/lib/skills"
import { explain, supabase } from "@/lib/supabase"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, Submit, TextArea, TextField } from "@/ui"

/* Career roles are the targets students choose. Each lists the skills it needs,
   the level required and how important each is. Students only see published
   roles; every change is written to the audit log by the database. */

const levelOptions: [string, string][] = [1, 2, 3, 4].map((n) => [String(n), `${n} · ${levelLabel[n]}`])
const importanceOptions: [string, string][] = (["essential", "important", "useful"] as Importance[]).map((i) => [
  i,
  importanceLabel[i],
])

function useRoles() {
  return useQuery({
    queryKey: ["admin-roles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_roles")
        .select("id, name, description, status, origin, reviewed_at, updated_at, role_skills(skill_id, required_level, importance, criteria, skills(name, category))")
        .order("name")
      if (error) throw new Error(explain(error))
      return data
    },
  })
}
type Role = NonNullable<ReturnType<typeof useRoles>["data"]>[number]

export function AdminRoles() {
  const roles = useRoles()
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const role = roles.data?.find((r) => r.id === selected) ?? null

  return (
    <>
      <PageHead
        title="Career roles"
        intro="The roles students can aim for, and the skills and levels each one needs. Students only see published roles."
        actions={<Button onClick={() => setAdding(true)}>Add role</Button>}
      />
      {roles.isLoading ? (
        <Loading />
      ) : roles.error ? (
        <LoadError error={roles.error} retry={() => roles.refetch()} />
      ) : !roles.data!.length ? (
        <section className="panel">
          <Empty title="No career roles yet" action={<Button onClick={() => setAdding(true)}>Add the first role</Button>}>
            Add a role, list the skills it needs, then publish it.
          </Empty>
        </section>
      ) : (
        <div className="stack" style={gap(20)}>
          <section className="panel">
            <table className="table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Skills</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {roles.data!.map((r) => (
                  <tr key={r.id} aria-selected={r.id === selected}>
                    <td>
                      <span className="table-title">{r.name}</span>
                      {r.origin === "suggested" && r.status === "draft" && (
                        <p className="muted small">Suggested by HI Skill. Check the levels before publishing.</p>
                      )}
                    </td>
                    <td data-label="Skills">
                      {r.role_skills.length} ({r.role_skills.filter((s) => s.importance === "essential").length} essential)
                    </td>
                    <td data-label="Status">
                      <State tone={r.status === "published" ? "teal" : r.status === "retired" ? "plain" : "line"}>
                        {roleStatusLabel[r.status]}
                      </State>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <Button size="sm" variant={r.id === selected ? "default" : "outline"} onClick={() => setSelected(r.id)}>
                        {r.id === selected ? "Editing" : "Edit"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {role && <RoleEditor key={role.id} role={role} />}
        </div>
      )}
      <AddRole open={adding} onOpenChange={setAdding} onCreated={setSelected} />
    </>
  )
}

function RoleEditor({ role }: { role: Role }) {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-roles"] })
  const details = useMutation({
    mutationFn: async (form: FormData) => {
      const { error } = await supabase
        .from("career_roles")
        .update({
          name: String(form.get("name")).trim(),
          description: String(form.get("description") ?? "").trim() || null,
        })
        .eq("id", role.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: refresh,
  })
  const status = useMutation({
    mutationFn: async (next: string) => {
      const { error } = await supabase.from("career_roles").update({ status: next }).eq("id", role.id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => {
      refresh()
      qc.invalidateQueries({ queryKey: ["career-roles"] })
    },
  })
  const skills = [...role.role_skills].sort(
    (a, b) =>
      importanceOrder[a.importance as Importance] - importanceOrder[b.importance as Importance] ||
      (a.skills?.name ?? "").localeCompare(b.skills?.name ?? ""),
  )
  const essential = skills.filter((s) => s.importance === "essential").length

  return (
    <section className="panel stack" style={gap(20)} aria-labelledby="role-editor">
      <div className="panel-head">
        <h2 id="role-editor">{role.name}</h2>
        <div className="row" style={gap(8)}>
          {role.status !== "published" && (
            <Button
              size="sm"
              disabled={status.isPending || essential === 0}
              title={essential === 0 ? "Add at least one essential skill first" : undefined}
              onClick={() => status.mutate("published")}
            >
              Publish
            </Button>
          )}
          {role.status === "published" && (
            <Button
              size="sm"
              variant="outline"
              disabled={status.isPending}
              onClick={() => {
                if (window.confirm(`Retire ${role.name}? Students can no longer choose it. Students who chose it keep it.`))
                  status.mutate("retired")
              }}
            >
              Retire
            </Button>
          )}
          {role.status !== "draft" && (
            <Button size="sm" variant="ghost" disabled={status.isPending} onClick={() => status.mutate("draft")}>
              Move to draft
            </Button>
          )}
        </div>
      </div>
      {status.error && <Notice tone="error">{status.error.message}</Notice>}
      {role.status === "draft" && essential === 0 && (
        <Notice>A role needs at least one essential skill before it can be published.</Notice>
      )}

      <form
        className="form"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault()
          details.mutate(new FormData(e.currentTarget))
        }}
      >
        {details.error && <Notice tone="error">{details.error.message}</Notice>}
        {details.isSuccess && !details.isPending && <Notice tone="success">Saved.</Notice>}
        <TextField label="Role name" name="name" defaultValue={role.name} required minLength={2} maxLength={80} />
        <TextArea
          label="What this role does"
          name="description"
          optional
          defaultValue={role.description ?? ""}
          maxLength={600}
          rows={2}
        />
        <div className="row">
          <Submit pending={details.isPending} variant="outline">
            Save details
          </Submit>
        </div>
      </form>

      <div className="stack" style={gap(12)}>
        <h3>Required skills</h3>
        <p className="muted small" style={{ margin: 0 }}>
          The level is what a graded assessment must show for the requirement to count as met. Students see this list
          once the role is published.
        </p>
        {skills.length === 0 ? (
          <Empty title="No skills yet">Add the skills this role needs below.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Skill</th>
                <th>Required level</th>
                <th>Importance</th>
                <th>What the assessment checks</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {skills.map((s) => (
                <RequirementRow key={s.skill_id} roleId={role.id} row={s} />
              ))}
            </tbody>
          </table>
        )}
        <AddRequirement role={role} />
      </div>
    </section>
  )
}

function RequirementRow({ roleId, row }: { roleId: string; row: Role["role_skills"][number] }) {
  const qc = useQueryClient()
  const [level, setLevel] = useState(String(row.required_level))
  const [importance, setImportance] = useState(row.importance)
  const [criteria, setCriteria] = useState(row.criteria ?? "")
  const changed =
    level !== String(row.required_level) || importance !== row.importance || criteria.trim() !== (row.criteria ?? "")
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("role_skills")
        .update({ required_level: Number(level), importance, criteria: criteria.trim() || null })
        .eq("role_id", roleId)
        .eq("skill_id", row.skill_id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-roles"] }),
  })
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("role_skills").delete().eq("role_id", roleId).eq("skill_id", row.skill_id)
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-roles"] }),
  })
  const name = row.skills?.name ?? "Unknown skill"
  return (
    <tr>
      <td>
        <span className="table-title">{name}</span>
        <p className="muted small">{row.skills?.category}</p>
        {(save.error || remove.error) && <p className="field-error">{(save.error ?? remove.error)!.message}</p>}
      </td>
      <td data-label="Required level">
        <SelectField label={`Required level for ${name}`} className="sr-label" value={level} onChange={(e) => setLevel(e.target.value)} options={levelOptions} />
      </td>
      <td data-label="Importance">
        <SelectField label={`Importance of ${name}`} className="sr-label" value={importance} onChange={(e) => setImportance(e.target.value)} options={importanceOptions} />
      </td>
      <td data-label="What the assessment checks">
        <TextField
          label={`What the assessment checks for ${name}`}
          className="sr-label"
          optional
          value={criteria}
          maxLength={400}
          placeholder="Optional"
          onChange={(e) => setCriteria(e.target.value)}
        />
      </td>
      <td>
        <div className="row" style={{ justifyContent: "flex-end", ...gap(8) }}>
          <Button size="sm" disabled={!changed || save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Remove ${name} from this role?`)) remove.mutate()
            }}
          >
            Remove
          </Button>
        </div>
      </td>
    </tr>
  )
}

function AddRequirement({ role }: { role: Role }) {
  const qc = useQueryClient()
  const library = useSkillLibrary()
  const taken = new Set(role.role_skills.map((s) => s.skill_id))
  const available = (library.data?.skills ?? []).filter((s) => !taken.has(s.id))
  const add = useMutation({
    mutationFn: async (form: FormData) => {
      const { error } = await supabase.from("role_skills").insert({
        role_id: role.id,
        skill_id: String(form.get("skill")),
        required_level: Number(form.get("level")),
        importance: String(form.get("importance")),
        criteria: String(form.get("criteria") ?? "").trim() || null,
      })
      if (error) throw new Error(explain(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-roles"] }),
  })
  if (library.isLoading) return <Loading rows={1} />
  if (library.error) return <LoadError error={library.error} retry={() => library.refetch()} />
  if (available.length === 0) return <p className="muted small">Every skill in the library is already on this role.</p>
  return (
    <form
      className="row"
      style={{ alignItems: "end", ...gap(12) }}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const form = e.currentTarget
        add.mutate(new FormData(form), { onSuccess: () => form.reset() })
      }}
    >
      <SelectField
        label="Add a skill"
        name="skill"
        required
        options={available.map((s) => [s.id, `${s.name} (${s.category})`] as [string, string])}
      />
      <SelectField label="Required level" name="level" defaultValue="2" options={levelOptions} />
      <SelectField label="Importance" name="importance" defaultValue="important" options={importanceOptions} />
      <TextField label="What the assessment checks" name="criteria" optional maxLength={400} />
      <Submit pending={add.isPending}>Add skill</Submit>
      {add.error && <Notice tone="error">{add.error.message}</Notice>}
    </form>
  )
}

function AddRole({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: (id: string) => void
}) {
  const qc = useQueryClient()
  const add = useMutation({
    mutationFn: async (form: FormData) => {
      const { data, error } = await supabase
        .from("career_roles")
        .insert({
          name: String(form.get("name")).trim(),
          description: String(form.get("description") ?? "").trim() || null,
        })
        .select("id")
        .single()
      if (error) throw new Error(explain(error))
      return data.id
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["admin-roles"] })
      onCreated(id)
      onOpenChange(false)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a career role</DialogTitle>
          <DialogDescription>It starts as a draft. Add its skills, then publish it.</DialogDescription>
        </DialogHeader>
        <form
          className="form"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault()
            add.mutate(new FormData(e.currentTarget))
          }}
        >
          {add.error && <Notice tone="error">{add.error.message}</Notice>}
          <TextField label="Role name" name="name" required minLength={2} maxLength={80} placeholder="For example: Data Engineer" />
          <TextArea label="What this role does" name="description" optional maxLength={600} rows={2} />
          <div className="row">
            <Submit pending={add.isPending}>Add role</Submit>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
