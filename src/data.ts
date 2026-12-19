export const reports = [
  {
    id: "python",
    title: "Python",
    claim: "Strong",
    level: "Working",
    label: "Evidence-supported",
    finding: "Your import kept book titles with commas intact.",
    source: "loans.py · Lines 18–26",
    detail:
      "The import read “History, Volume 2” as one title. A plain split on commas would have lost part of it.",
    snippet: `def read_loans(stream):
    rows = csv.DictReader(stream)
    loans = []
    for row in rows:
        loans.append({
            "title": row["title"].strip(),
            "member": row["member"]
        })
    return loans`,
    limit:
      "The practical check for an empty title failed. Confidence is moderate because the task and source agree for one file format.",
    next: "Test what happens when a title is missing.",
    marks: ["7 / 9", "5 / 6", "3 / 4"],
  },
  {
    id: "sql",
    title: "SQL",
    claim: "Working",
    level: "Insufficient evidence",
    label: "Claimed",
    finding: "No database query was included in this project.",
    source: "Review project files",
    detail:
      "This version includes a Python script and a CSV file. Neither shows how you would join or filter database records.",
    snippet: "loans.py\nloans.csv\nREADME.md",
    limit:
      "No SQL task has been assessed. Missing evidence tells us nothing about your ability to write a query.",
    next: "Find the titles of overdue books using a SQL query.",
    marks: ["Not attempted", "Not attempted", "Not attempted"],
  },
  {
    id: "git",
    title: "Git",
    claim: "Working",
    level: "In review",
    label: "Assessed",
    finding: "You identified how to record a change in Git.",
    source: "Knowledge check · Git",
    detail:
      "You identified the command that records a staged change. A separate question on branching needs practice.",
    snippet: 'git add loans.py\ngit commit -m "Preserve quoted book titles"',
    limit:
      "This knowledge check does not establish independent use of Git. The project history is pending review.",
    next: "Practise making a new branch for a bug fix.",
    marks: ["2 / 3", "Pending", "Not attempted"],
  },
]
export type Job = {
  id: string
  role: string
  company: string
  location: string
  mode: string
  skills: string[]
  preferred: string
  description: string
}
export const company = "Kaveri Systems"
export const openings: Job[] = [
  {
    id: "developer",
    role: "Junior Software Developer",
    company,
    location: "Hubballi",
    mode: "Hybrid",
    skills: ["Python", "SQL"],
    preferred: "Git",
    description:
      "Help maintain a library platform. Write import tools, check data quality and investigate problems reported by librarians.",
  },
  {
    id: "analyst",
    role: "Junior Data Analyst",
    company: "Tamarind Research",
    location: "Bengaluru",
    mode: "Remote",
    skills: ["SQL", "Spreadsheets"],
    preferred: "Python",
    description: "Prepare weekly reports and explain changes in sales to independent shop owners.",
  },
  {
    id: "web",
    role: "Web Developer Trainee",
    company: "Mango Leaf Studio",
    location: "Mysuru",
    mode: "On-site",
    skills: ["JavaScript", "HTML and CSS"],
    preferred: "Git",
    description: "Build accessible forms and responsive websites with a small product design team.",
  },
  {
    id: "qa",
    role: "QA Tester",
    company,
    location: "Pune",
    mode: "Remote",
    skills: ["Software testing", "Debugging"],
    preferred: "Python",
    description: "Reproduce problems in web forms, write small test cases and document what changed.",
  },
  {
    id: "backend",
    role: "Backend Trainee",
    company: "Rainline Labs",
    location: "Hyderabad",
    mode: "Hybrid",
    skills: ["Python", "SQL", "APIs and JSON"],
    preferred: "Git",
    description:
      "Create and test data APIs for local delivery teams. Work alongside a mentor on code review.",
  },
]
export const stages = [
  "Applied",
  "Under review",
  "Shortlisted",
  "Interview",
  "Not selected",
  "Withdrawn",
] as const
export type Stage = (typeof stages)[number]
export type Application = {
  jobId: string
  share: boolean
  resume: string
  name: string
  education: string
  history: { stage: Stage; date: string }[]
}
export type Project = {
  title: string
  contribution: string
  skill: string
  files: string[]
  submitted: boolean
}
export type Attempt = {
  knowledge: string
  practical: string
  viva: string
  step: number
  complete: boolean
}
export const blankAttempt: Attempt = { knowledge: "", practical: "", viva: "", step: 0, complete: false }
export const blankProject: Project = {
  title: "",
  contribution: "",
  skill: "Python",
  files: [],
  submitted: false,
}
export const dateNow = () =>
  new Date().toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }) + " IST"

export type DemoState = {
  name: string
  education: string
  skill: string
  language: "en" | "hi" | "kn"
  joined: boolean
  project: Project
  attempts: Record<string, Attempt>
  discover: boolean
  jobs: Job[]
  closed: string[]
  applications: Application[]
  shortlist: Record<string, string>
  recruiter: string
  extraRecruiters: string[]
  suspended: string[]
  reviews: { skill: string; note: string; resolution: string }[]
  activity: string[]
  messages: { topic: string; message: string }[]
}
export const initial: DemoState = {
  name: "Jaya Desai",
  education: "Computer science",
  skill: "Python",
  language: "en",
  joined: false,
  project: blankProject,
  attempts: {},
  discover: false,
  jobs: openings,
  closed: [],
  applications: [],
  shortlist: {},
  recruiter: "kaveri.hiring",
  extraRecruiters: [],
  suspended: [],
  reviews: [],
  activity: [],
  messages: [],
}
export function navigate(path: string) {
  location.hash = "/" + path
}
export function reportFor(id: string) {
  return reports.find((r) => r.id === id) ?? reports[0]
}
export const shareSummary =
  "Python · Working. Preserved quoted titles in a CSV import. Missing-title check failed. Provisional AI finding."
