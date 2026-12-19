/**
 * Reusable charts. Every chart answers one question, says so in its caption,
 * and offers the same numbers as a table, so nothing is reachable by hover alone.
 * Colours: the stage ramp in lib/skills.ts is one teal hue, light to dark
 * (validated as an ordinal ramp on white); "Insufficient evidence" is a neutral
 * grey because it isn't a step on that path. Claimed levels are drawn in grey as
 * context, demonstrated levels in teal.
 */
import { useId, useState, type ReactNode } from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { levelLabel } from "@/lib/format"
import { stages, type Stage } from "@/lib/skills"

export const ink = {
  primary: "#19232d",
  secondary: "#4e5d6b",
  grid: "#e6eaee",
  axis: "#c4ccd3",
  claimed: "#a9b4be",
  demonstrated: "#12665f",
}
const tick = { fill: ink.secondary, fontSize: 12 }

type Row = Record<string, string | number | null>

export function ChartFrame({
  title,
  question,
  children,
  table,
  empty,
  legend,
}: {
  title: string
  question: string
  children: ReactNode
  table?: { columns: string[]; rows: (string | number)[][] }
  empty?: ReactNode
  legend?: ReactNode
}) {
  const [showTable, setShowTable] = useState(false)
  const id = useId()
  return (
    <figure className="chart" aria-labelledby={id}>
      <figcaption className="chart-head">
        <div>
          <h3 id={id}>{title}</h3>
          <p>{question}</p>
        </div>
        {table && !empty && (
          <button type="button" className="text-link small" onClick={() => setShowTable((v) => !v)}>
            {showTable ? "Show chart" : "Show as table"}
          </button>
        )}
      </figcaption>
      {empty ? (
        <div className="chart-empty">{empty}</div>
      ) : showTable && table ? (
        <div className="chart-table">
          <table className="table">
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j} data-label={table.columns[j]}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend}
          {children}
        </>
      )}
    </figure>
  )
}

export function Legend({ items }: { items: { label: string; color: string; value?: ReactNode; shape?: "box" | "line" }[] }) {
  return (
    <ul className="chart-legend">
      {items.map((i) => (
        <li key={i.label}>
          <span className="key" data-shape={i.shape ?? "box"} style={{ background: i.color }} aria-hidden />
          <span>{i.label}</span>
          {i.value != null && <strong>{i.value}</strong>}
        </li>
      ))}
    </ul>
  )
}

type TipItem = { name?: unknown; value?: unknown; color?: string; payload?: unknown; dataKey?: unknown }
function Tip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean
  payload?: readonly TipItem[]
  label?: unknown
  format?: (value: unknown, name: string) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tip">
      {label != null && label !== "" && <p className="chart-tip-title">{String(label)}</p>}
      {payload.map((p, i) => (
        <p key={i} className="chart-tip-row">
          <span className="key" data-shape="line" style={{ background: p.color }} aria-hidden />
          <strong>{format ? format(p.value, String(p.name)) : String(p.value)}</strong>
          <span>{String(p.name)}</span>
        </p>
      ))}
    </div>
  )
}

const levelTick = (v: number) => (v === 0 ? "None" : (levelLabel[v] ?? String(v)))
const levelText = (v: unknown) => (typeof v === "number" ? `${v} · ${levelTick(v)}` : "Not yet demonstrated")

/** Part to whole: how many claimed skills sit at each stage. */
export function StageDonut({ counts }: { counts: Record<Stage, number> }) {
  const data = stages.map((s) => ({ name: s.label, value: counts[s.id], color: s.color })).filter((d) => d.value > 0)
  const total = data.reduce((a, d) => a + d.value, 0)
  return (
    <div className="donut">
      <div className="donut-plot">
        <ResponsiveContainer width="100%" height={200}>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="#fff"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
            <Tooltip content={(p) => <Tip {...p} label="" format={(v) => `${v} of ${total}`} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-total" aria-hidden>
          <strong>{total}</strong>
          <span>{total === 1 ? "skill" : "skills"}</span>
        </div>
      </div>
      <Legend
        items={stages.map((s) => ({ label: s.label, color: s.color, value: counts[s.id] }))}
      />
    </div>
  )
}

/** Claimed level next to the demonstrated level, per skill. */
export function LevelBars({ rows }: { rows: { name: string; claimed: number; demonstrated: number | null }[] }) {
  const height = Math.max(160, rows.length * 44 + 40)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }} barGap={2} barCategoryGap="28%">
        <CartesianGrid horizontal={false} stroke={ink.grid} />
        <XAxis
          type="number"
          domain={[0, 4]}
          ticks={[0, 1, 2, 3, 4]}
          tickFormatter={levelTick}
          tick={tick}
          axisLine={{ stroke: ink.axis }}
          tickLine={false}
        />
        <YAxis type="category" dataKey="name" width={150} tick={{ ...tick, fill: ink.primary }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: "rgba(18,102,95,0.06)" }} content={(p) => <Tip {...p} format={levelText} />} />
        <Bar dataKey="claimed" name="Claimed" fill={ink.claimed} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />
        <Bar dataKey="demonstrated" name="Demonstrated" fill={ink.demonstrated} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Count of skills per category, split by stage. */
export function CategoryBars({ rows }: { rows: Row[] }) {
  const height = Math.max(140, rows.length * 38 + 40)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }} barCategoryGap="30%">
        <CartesianGrid horizontal={false} stroke={ink.grid} />
        <XAxis type="number" allowDecimals={false} tick={tick} axisLine={{ stroke: ink.axis }} tickLine={false} />
        <YAxis type="category" dataKey="category" width={130} tick={{ ...tick, fill: ink.primary }} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: "rgba(18,102,95,0.06)" }}
          content={(p) => <Tip {...p} payload={p.payload?.filter((x) => Number(x.value) > 0)} format={(v) => `${v}`} />}
        />
        {stages.map((s) => (
          <Bar key={s.id} dataKey={s.id} name={s.label} stackId="a" fill={s.color} stroke="#fff" strokeWidth={1} maxBarSize={18} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Things done per week, for the last weeks. */
export function WeeklyBars({ rows }: { rows: { week: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -20 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke={ink.grid} />
        <XAxis dataKey="week" tick={tick} axisLine={{ stroke: ink.axis }} tickLine={false} interval="preserveStartEnd" />
        <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: "rgba(18,102,95,0.06)" }}
          content={(p) => <Tip {...p} label={p.label ? `Week of ${p.label}` : ""} format={(v) => `${v} ${v === 1 ? "action" : "actions"}`} />}
        />
        <Bar dataKey="count" name="Recorded actions" fill={ink.demonstrated} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Shape of claimed against demonstrated levels. Only drawn for skills that have both. */
export function LevelRadar({ rows }: { rows: { name: string; claimed: number; demonstrated: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <RadarChart data={rows} outerRadius="72%">
        <PolarGrid stroke={ink.grid} />
        <PolarAngleAxis dataKey="name" tick={{ ...tick, fill: ink.primary }} />
        <PolarRadiusAxis domain={[0, 4]} tickCount={5} tick={false} axisLine={false} />
        <Tooltip content={(p) => <Tip {...p} format={levelText} />} />
        <Radar name="Claimed" dataKey="claimed" stroke={ink.claimed} fill={ink.claimed} fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
        <Radar name="Demonstrated" dataKey="demonstrated" stroke={ink.demonstrated} fill={ink.demonstrated} fillOpacity={0.18} strokeWidth={2} isAnimationActive={false} />
      </RadarChart>
    </ResponsiveContainer>
  )
}
