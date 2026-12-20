import { useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Building2, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, MapPin, Search, Tag } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { date, salary } from "@/lib/format"
import { explain, supabase } from "@/lib/supabase"
import { JobList } from "@/pages/site"
import { Empty, gap, LoadError, Loading, Notice, PageHead, SelectField, State, TextField } from "@/ui"

/* Live vacancies come from the licensed Adzuna API through the HI Skill backend,
   which holds the keys. Listings are shown as Adzuna's, linked to Adzuna's advert
   page, and never stored. HI Skill jobs (verified employers, apply here) are a
   separate tab so the two are never mixed up. */

type MarketStatus = { provider: "adzuna"; configured: boolean; country: string; message: string | null }
type MarketJob = {
  id: string
  title: string
  company: string | null
  location: string | null
  description: string
  url: string
  posted_at: string | null
  salary_min: number | null
  salary_max: number | null
  salary_is_estimate: boolean
  contract_type: string | null
  contract_time: string | null
  category: string | null
}
type MarketResults = {
  provider: "adzuna"
  attribution_url: string
  total: number
  page: number
  page_size: number
  jobs: MarketJob[]
}

const contractLabel: Record<string, string> = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  permanent: "Permanent",
}

type Search = { q: string; where: string; contract: string; days: string; sort: string; page: number }

function readSearch(params: URLSearchParams): Search {
  const page = Number(params.get("page") ?? "1")
  return {
    q: params.get("q") ?? "",
    where: params.get("where") ?? "",
    contract: params.get("contract") ?? "",
    days: params.get("days") ?? "",
    sort: params.get("sort") ?? "relevance",
    page: Number.isInteger(page) && page >= 1 && page <= 50 ? page : 1,
  }
}

function toParams(s: Search, tab: string) {
  const out = new URLSearchParams()
  if (tab !== "market") out.set("tab", tab)
  if (s.q.trim()) out.set("q", s.q.trim())
  if (s.where.trim()) out.set("where", s.where.trim())
  if (s.contract) out.set("contract", s.contract)
  if (s.days) out.set("days", s.days)
  if (s.sort !== "relevance") out.set("sort", s.sort)
  if (s.page > 1) out.set("page", String(s.page))
  return out
}

/** The student's claimed skills with their aliases, to point out which ones a listing mentions. */
function useMySkillTerms() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ["my-skill-terms", session?.user.id],
    enabled: !!session,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_skills")
        .select("skills(name, skill_aliases(alias))")
      if (error) throw new Error(explain(error))
      return (data ?? [])
        .map((row) => row.skills)
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map((s) => ({ name: s.name, terms: [s.name, ...(s.skill_aliases ?? []).map((a) => a.alias)] }))
    },
  })
}

function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Whole-term match. Very short terms (R, C, Go) must match case as well, to avoid noise. */
function mentions(text: string, skills: { name: string; terms: string[] }[]) {
  return skills
    .filter((skill) =>
      skill.terms.some((term) => {
        const t = term.trim()
        if (!t) return false
        const pattern = new RegExp(`(?<![A-Za-z0-9])${escape(t)}(?![A-Za-z0-9+#&])`, t.length <= 2 ? "" : "i")
        return pattern.test(text)
      }),
    )
    .map((skill) => skill.name)
}

export function JobMarket() {
  const [params, setParams] = useSearchParams()
  const tab = params.get("tab") === "hiskill" ? "hiskill" : "market"
  const applied = readSearch(params)
  const [draft, setDraft] = useState(applied)

  function submit(next: Search) {
    setParams(toParams(next, tab))
  }

  return (
    <>
      <PageHead
        title="Job market"
        intro="Browse live vacancies across India, and jobs from employers HI Skill has checked."
      />
      <div className="row" role="group" aria-label="Which jobs to show" style={{ ...gap(8), marginBottom: 20 }}>
        <Button
          variant={tab === "market" ? "default" : "outline"}
          aria-pressed={tab === "market"}
          onClick={() => setParams(toParams(applied, "market"))}
        >
          Live market
        </Button>
        <Button
          variant={tab === "hiskill" ? "default" : "outline"}
          aria-pressed={tab === "hiskill"}
          onClick={() => setParams(toParams(applied, "hiskill"))}
        >
          On HI Skill
        </Button>
      </div>

      {tab === "market" ? (
        <>
          <form
            className="panel stack"
            role="search"
            style={gap(16)}
            onSubmit={(e) => {
              e.preventDefault()
              submit({ ...draft, page: 1 })
            }}
          >
            <div className="row" style={{ alignItems: "end", ...gap(12) }}>
              <TextField
                label="Role or keywords"
                placeholder="For example: python developer"
                value={draft.q}
                maxLength={100}
                onChange={(e) => setDraft({ ...draft, q: e.target.value })}
                style={{ minWidth: "min(300px, 80vw)" }}
              />
              <TextField
                label="City or state"
                placeholder="For example: Bengaluru"
                value={draft.where}
                maxLength={100}
                onChange={(e) => setDraft({ ...draft, where: e.target.value })}
              />
            </div>
            <div className="row" style={{ alignItems: "end", ...gap(12) }}>
              <SelectField
                label="Job type"
                value={draft.contract}
                onChange={(e) => setDraft({ ...draft, contract: e.target.value })}
                options={[
                  ["", "Any"],
                  ["full_time", "Full-time"],
                  ["part_time", "Part-time"],
                  ["permanent", "Permanent"],
                  ["contract", "Contract"],
                ]}
              />
              <SelectField
                label="Posted"
                value={draft.days}
                onChange={(e) => setDraft({ ...draft, days: e.target.value })}
                options={[
                  ["", "Any time"],
                  ["1", "Last 24 hours"],
                  ["7", "Last 7 days"],
                  ["30", "Last 30 days"],
                ]}
              />
              <SelectField
                label="Sort by"
                value={draft.sort}
                onChange={(e) => setDraft({ ...draft, sort: e.target.value })}
                options={[
                  ["relevance", "Best match"],
                  ["date", "Newest"],
                  ["salary", "Highest salary"],
                ]}
              />
              <Button type="submit">
                <Search aria-hidden /> Search
              </Button>
            </div>
          </form>
          <MarketResultsList search={applied} onPage={(page) => submit({ ...applied, page })} />
        </>
      ) : (
        <section className="panel">
          <p className="muted" style={{ marginTop: 0 }}>
            Vacancies posted on HI Skill by employers we have checked. You apply here and choose what to share.
          </p>
          <JobList
            emptyAction={
              <Button variant="outline" onClick={() => setParams(toParams(applied, "market"))}>
                Browse the live market
              </Button>
            }
          />
        </section>
      )}
    </>
  )
}

function MarketResultsList({ search, onPage }: { search: Search; onPage: (page: number) => void }) {
  const status = useQuery({
    queryKey: ["job-market-status"],
    queryFn: () => api<MarketStatus>("/jobs/market/status"),
    staleTime: 60_000,
  })
  const query = useMemo(() => {
    const p = new URLSearchParams({ page: String(search.page), sort: search.sort })
    if (search.q.trim()) p.set("q", search.q.trim())
    if (search.where.trim()) p.set("where", search.where.trim())
    if (search.contract) p.set("contract", search.contract)
    if (search.days) p.set("days", search.days)
    return p.toString()
  }, [search])
  const results = useQuery({
    queryKey: ["job-market", query],
    queryFn: () => api<MarketResults>("/jobs/market?" + query),
    enabled: status.data?.configured === true,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
  })
  const skills = useMySkillTerms()

  if (status.isLoading) return <Loading rows={4} />
  if (status.error) return <LoadError error={status.error} retry={() => status.refetch()} />
  if (!status.data!.configured)
    return (
      <Notice title="The live job market isn't connected yet">
        <p>{status.data!.message}</p>
        <p style={{ marginTop: 8 }}>
          Until then, you can still browse{" "}
          <Link className="link" to="/student/jobs?tab=hiskill">
            jobs on HI Skill
          </Link>
          .
        </p>
      </Notice>
    )
  if (results.isLoading) return <Loading rows={5} />
  if (results.error) return <LoadError error={results.error} retry={() => results.refetch()} />

  const data = results.data!
  const lastPage = Math.min(50, Math.max(1, Math.ceil(data.total / data.page_size)))
  const searched = search.q || search.where || search.contract || search.days

  if (data.jobs.length === 0)
    return (
      <section className="panel">
        <Empty title={searched ? "No vacancies match your search" : "No vacancies found"}>
          Try fewer words, a nearby city or a longer date range.
        </Empty>
      </section>
    )

  return (
    <section className="panel" aria-busy={results.isFetching}>
      <div className="panel-head">
        <h2>
          {data.total.toLocaleString("en-IN")} {data.total === 1 ? "vacancy" : "vacancies"}
        </h2>
        <span className="muted small">
          Listings from{" "}
          <a className="link" href={data.attribution_url} target="_blank" rel="noopener noreferrer">
            Adzuna
          </a>
          . HI Skill hasn't checked these employers. You apply on their site.
        </span>
      </div>
      <div className="job-list">
        {data.jobs.map((job) => (
          <MarketRow key={job.id} job={job} attribution={data.attribution_url} skills={skills.data ?? []} />
        ))}
      </div>
      <nav className="row" aria-label="Pages" style={{ justifyContent: "space-between", marginTop: 20, ...gap(12) }}>
        <Button variant="outline" disabled={data.page <= 1 || results.isFetching} onClick={() => onPage(data.page - 1)}>
          <ChevronLeft aria-hidden /> Previous
        </Button>
        <span className="muted small">
          Page {data.page} of {lastPage}
        </span>
        <Button
          variant="outline"
          disabled={data.page >= lastPage || results.isFetching}
          onClick={() => onPage(data.page + 1)}
        >
          Next <ChevronRight aria-hidden />
        </Button>
      </nav>
    </section>
  )
}

function MarketRow({
  job,
  attribution,
  skills,
}: {
  job: MarketJob
  attribution: string
  skills: { name: string; terms: string[] }[]
}) {
  const pay = salary(job.salary_min, job.salary_max)
  const kind = [job.contract_time, job.contract_type].filter(Boolean).map((k) => contractLabel[k!] ?? k)
  const matched = mentions(`${job.title} ${job.description}`, skills)
  return (
    <article className="job-row">
      <div className="stack" style={gap(6)}>
        <h3>
          <a className="text-link" href={job.url} target="_blank" rel="noopener noreferrer nofollow">
            {job.title} <ExternalLink size={14} aria-label="opens on Adzuna in a new tab" />
          </a>
        </h3>
        <div className="job-facts">
          {job.company && (
            <span className="row" style={gap(6)}>
              <Building2 size={15} aria-hidden /> {job.company}
            </span>
          )}
          {job.location && (
            <span className="row" style={gap(6)}>
              <MapPin size={15} aria-hidden /> {job.location}
            </span>
          )}
          {pay && <span>{job.salary_is_estimate ? `${pay} (Adzuna estimate)` : pay}</span>}
          {kind.length > 0 && <span>{kind.join(", ")}</span>}
          {job.category && (
            <span className="row" style={gap(6)}>
              <Tag size={15} aria-hidden /> {job.category}
            </span>
          )}
        </div>
        {job.description && <p className="muted small" style={{ margin: 0 }}>{job.description}</p>}
        {matched.length > 0 && (
          <div className="chips" style={{ marginTop: 4 }} aria-label="Your claimed skills this listing mentions">
            <span className="muted small">Mentions your skills:</span>
            {matched.map((name) => (
              <State key={name} tone="teal">
                {name}
              </State>
            ))}
          </div>
        )}
      </div>
      <div className="stack small" style={{ ...gap(4), textAlign: "right" }}>
        {job.posted_at && (
          <span className="muted row" style={{ ...gap(6), justifyContent: "end" }}>
            <CalendarDays size={14} aria-hidden /> {date(job.posted_at)}
          </span>
        )}
        <a className="link" href={attribution} target="_blank" rel="noopener noreferrer">
          Adzuna
        </a>
      </div>
    </article>
  )
}
