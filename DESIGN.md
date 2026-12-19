---
version: alpha
name: HI Skill
description: An India-first skill verification and recruitment platform. Pair each finding with its evidence, uncertainty and next action.
colors:
  primary: "#12665F"
  primary-pressed: "#0E514C"
  primary-tint: "#E3F2EF"
  canvas: "#F6F8FA"
  surface: "#FFFFFF"
  ink: "#19232D"
  muted: "#4E5D6B"
  outline: "#697987"
  rule: "#D6DDE3"
  inset: "#ECF0F3"
typography:
  display: { fontFamily: Geist, fontSize: 3.75rem, fontWeight: 650, lineHeight: 1.08, letterSpacing: -0.04em }
  page: { fontFamily: Geist, fontSize: 2rem, fontWeight: 650, lineHeight: 1.25, letterSpacing: -0.025em }
  section: { fontFamily: Geist, fontSize: 1.375rem, fontWeight: 600, lineHeight: 1.36, letterSpacing: -0.015em }
  title: { fontFamily: Geist, fontSize: 1.125rem, fontWeight: 600, lineHeight: 1.45 }
  body: { fontFamily: Geist, fontSize: 1rem, fontWeight: 400, lineHeight: 1.625 }
  action: { fontFamily: Geist, fontSize: 1rem, fontWeight: 600, lineHeight: 1.5 }
  label: { fontFamily: Geist, fontSize: 0.875rem, fontWeight: 600, lineHeight: 1.5 }
  detail: { fontFamily: Geist, fontSize: 0.875rem, fontWeight: 400, lineHeight: 1.5 }
  value: { fontFamily: Geist Mono, fontSize: 0.875rem, fontWeight: 500, lineHeight: 1.5 }
  code: { fontFamily: Geist Mono, fontSize: 1rem, fontWeight: 400, lineHeight: 1.625 }
  hindi: { fontFamily: Noto Sans Devanagari, fontSize: 1rem, fontWeight: 400, lineHeight: 1.75 }
  kannada: { fontFamily: Noto Sans Kannada, fontSize: 1rem, fontWeight: 400, lineHeight: 1.75 }
rounded:
  tag: 4px
  control: 8px
  panel: 16px
  sample: 24px
spacing:
  unit: 4px
  related: 8px
  compact: 12px
  column: 16px
  panel: 24px
  block: 32px
  region: 48px
  spread: 96px
motion:
  press: { duration: 100ms, timingFunction: ease-out }
  reveal: { duration: 200ms, timingFunction: "cubic-bezier(0.2, 0, 0, 1)" }
  cascade: { duration: 200ms, delay: 32ms, timingFunction: ease-out }
  progress: { duration: 1800ms, timingFunction: ease-in-out }
components:
  workspace:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "{spacing.compact}"
  button-primary-hover:
    backgroundColor: "{colors.primary-pressed}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
  button-disabled:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.muted}"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "{spacing.compact}"
  field-boundary:
    backgroundColor: "{colors.outline}"
    width: 1px
  divider:
    backgroundColor: "{colors.rule}"
    height: 1px
  nav-current:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
  next-step:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
  report-sample:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sample}"
    padding: "{spacing.block}"
  evidence-link:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.action}"
  evidence-label:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.tag}"
  raw-result:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.value}"
  assessment-editor:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.control}"
  error-message:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
---

# HI Skill — Design system and Part 1 product specification

## Overview

**Don't just claim your skills. Prove them.**

HI Skill helps students in India show what they can build, explain their own decisions and find jobs that call for those skills. A recruiter should be able to follow a requirement all the way to a piece of work. A student should be able to follow the same path back, question a finding and see what to try next.

**Status** — Part 1 for review. The core scope, scoring, attempt, privacy and ownership decisions were approved on 20 Dec 2026. See [Approved Part 1 decisions](#approved-part-1-decisions--20-dec-2026). The product direction and constraints marked **Confirmed** come from the brief. The visual system, interaction details, sample copy and release split are **proposals**. Screens describe intended behaviour. Nothing in this document implies a live feature, a validated score or approval to start Parts 2–4.

[Visual system](#colors) · [Components](#components) · [Sitemap and screens](#sitemap-and-screen-specifications) · [13 journeys](#user-journeys) · [Verification report](#verification-report) · [Recruiter review](#recruiter-review) · [Fairness](#accessibility-and-fairness) · [Release decisions](#release-scope-and-decisions)

### Visual theme and atmosphere

Use the calm precision of an annotated project report. Start with a cool, nearly white page, dark type, fine horizontal rules and a single deep teal action. Leave a generous margin beside a finding. A short square bracket in that margin points to the exact source that supports it. Repeat that bracket on the homepage sample, the student's report and the recruiter's comparison. This is the recognisable HI Skill detail.

On a ten-point scale, use **density 4, asymmetry 7, motion 4** for public pages. Move to **5, 5, 3** for student work and **7, 3, 2** for review queues. Keep reading order predictable during assessments. Give the most space to the user's work.

**Mark and wordmark.** Draw an H from two facing square brackets joined at the middle on a 24 px grid. Pair it with the exact wordmark **HI Skill** in Geist 650. Set the mark in teal and the name in ink, with 8 px between them and 8 px clear space around the lockup. Use the mark alone at 24 px only when the full name is otherwise available. Avoid seals and checkmark crests that imply accreditation.

### Product direction

**Confirmed.** The platform connects project analysis, knowledge checks, practical work, a project-specific AI viva, a transparent report, improvement advice and hiring. AI findings are provisional. A thin record says little about someone's ability. Keep the four audiences separate.

| Audience | Problem to solve | What the design must make possible |
|---|---|---|
| Public visitor | A verification claim is hard to judge from a slogan. | Inspect a labelled example, see the method and limits, browse public jobs and find the correct sign-in. |
| Student | A CV rarely shows which part of a group project was theirs. | Identify a contribution, demonstrate it, correct misunderstandings and choose who sees it. |
| Recruiter | A skill keyword can hide the difference between a claim and observed work. | Set explicit requirements, inspect permitted evidence, compare like for like and record a decision. |
| Administrator | A failed analysis or questionable score can affect someone's opportunity. | Trace an issue to its source, review a decision and preserve the history of changes. |

**Core sequence** — Register → complete profile → submit project → analyse project and documents → review claims and evidence → knowledge → practical → AI viva → report → improvement plan → optional recruiter discovery → job matching and applications. Public job browsing remains open. Discovery consent and applying to a particular job are separate choices.

## Colors

Use one light palette across all portals. Teal marks a decision, link or selection. A person's proficiency never changes the colour of their name, photo or row.

| Token | Colour | Role |
|---|---|---|
| `primary` | Deep teal `#12665F` | Primary action, underlined link, current navigation marker, focus ring and source bracket. |
| `primary-pressed` | Dark teal `#0E514C` | Hover and pressed fill for the primary action, hover ink for links. |
| `primary-tint` | Pale teal `#E3F2EF` | Selected item background. Pair with a solid marker or check and a text label. |
| `canvas` | Cool paper `#F6F8FA` | Page background, code editor and generous margins. |
| `surface` | White `#FFFFFF` | Reading surface, input fill and type on deep teal. |
| `ink` | Slate ink `#19232D` | Headings, body, critical warnings and solid icons. |
| `muted` | Graphite `#4E5D6B` | Captions, timestamps, hints and readable disabled labels. |
| `outline` | Steel `#697987` | Essential control boundaries and unselected icons. Keep it out of text. |
| `rule` | Hairline `#D6DDE3` | Decorative row separators and skeleton blocks only. |
| `inset` | Mist `#ECF0F3` | Code output, status labels, disabled controls and inline notices. |

White on deep teal gives **6.79∶1** contrast. Slate ink on white gives **15.91∶1**, graphite on cool paper **6.36∶1**, and steel against white **4.48∶1** for control edges. Keep the teal shades below 80% HSL saturation. Use shape, weight and literal status text to distinguish success, warning, error and missing evidence, including in greyscale.

## Typography

Use **Geist** for Latin text and **Geist Mono** for code, raw marks, durations, dates, identifiers and every numeric column in dense views. Fall back to Noto Sans and the device sans-serif, or the device monospace for code. Align numeric comparisons on the denominator. Keep explanations in proportional type and lines within 65 characters.

| Role | Size at a 16 px base | Use |
|---|---|---|
| Display | 36–60 px, 650 | Only the public headline. Scale with `clamp(2.25rem, 5vw, 3.75rem)`. |
| Page | 26–32 px, 650 | One heading per page, `clamp(1.625rem, 3vw, 2rem)`. |
| Section / title | 22 / 18 px, 600 | Group title, then task or skill. Keep the difference visible without a box. |
| Body / action | 16 px, 400 / 600 | Questions, fields, findings and buttons. Make the action wrap if necessary. |
| Label / detail / value | 14 px, 600 / 400 / 500 | Field names, supporting facts and compact values. Never shrink critical instructions to fit. |
| Code | 16 px, 400 | Editable content, meaningful indentation and line numbers in a separate gutter. |

For **हिन्दी** use Noto Sans Devanagari. For **ಕನ್ನಡ** use Noto Sans Kannada. Keep the hierarchy by size and weight, reset tracking to normal and allow 1.75 line height for body and at least 1.4 for headings. Grow rows for above-line and below-line marks. Keep identifiers and code unchanged when switching languages. A missing web font must leave the task readable.

## Layout

Use CSS Grid with a centred container and left-aligned content. Place every element in its own space. Maintain the same reading and keyboard order when columns collapse.

| Viewport | Structure | Navigation and content |
|---|---|---|
| 1,200 px and up | 12 tracks, 24 px gaps, 40 px outer margins. Public content up to 1,280 px, workspaces up to 1,440 px including navigation. | Horizontal public navigation. Portals use a 232 px labelled side rail and a 64 px header. Split the remaining space 2∶1 for task and context. |
| 768–1,199 px | 8 tracks, 20 px gaps, 24 px margins. | Use a menu button in the header. Allow a 5∶3 split only if both regions fit. Move filters and supporting material into the reading flow first. |
| Below 768 px | One column, 16 px margins and gaps. No page-level horizontal scrolling. | Replace navigation with a labelled, expandable menu. Stack form groups, tables as labelled records, and comparisons by requirement. Place the current action before supplementary detail. |

Keep a 4 px rhythm. Use 8 px within a label group, 12 px for compact row padding, 16 px between controls, 24 px inside panels and 32 px between related blocks. Public section gaps use `clamp(3rem, 8vw, 6rem)`. Use `min-height: 100dvh` for a full-height workspace. Let it lengthen with zoom or an on-screen keyboard. Give prose its own measure, forms a 560 px maximum and reports an 880 px reading area.

### Public opening

At desktop width, reserve seven tracks for the headline, one for space and four for an example report. Set **Don't just claim your skills.** on the first line group and **Prove them.** on the next. At the sentence break place a small inline crop of a library loan slip, 1.6 em wide by 0.85 em high with an 8 px radius. Use a local illustration with ruled paper and a teal stamp, no personal data or legible text. Keep the phrase continuous for a screen reader. Move the crop below the complete headline on phones and omit it in low-data mode.

Below the headline, write “Show your part in a project, answer questions about it and choose what recruiters can see.” Use one filled action, **Create student account**. The header carries plain sign-in links. On the right, label the specimen **Example report** and show Python, the student's contribution, a source link and one limit. On mobile the specimen follows the action. Continue with a staggered two-column walkthrough of submitting, demonstrating and sharing work.

## Elevation & Depth

Prefer a flat white document with 1 px rules. Reserve the lifted surface for the next task, sample report or a decision that needs separate attention. Use one soft slate shadow, `0 8px 24px rgba(25,35,45,0.08)`, on the lifted surface. Use a single surrounding surface for an entire assessment or result list. Keep rows, navigation, editor controls and secondary panels flat. Expand detail in place or open a dedicated page so it never covers an answer.

## Shapes

Use 4 px corners for short static labels, 8 px for fields and actions, 16 px for the task panel and 24 px only on the public report sample. Avoid pill-shaped prose. Draw each source bracket as a 2 px vertical stroke with two 8 px inward ticks in a 16 px gutter. Align its top with the first source line and its foot with the last. Omit it when there is no source.

Use Lucide outline icons at 20 px with consistent 2 px strokes. A file denotes a source, a clipboard a test, a lock a permission and an alert triangle a problem. Pair unfamiliar icons with words. Suppress purely decorative marks for assistive technology. Use initials or a neutral local SVG when an avatar is appropriate. Omit portraits from evidence review.

## Motion & Micro-interaction

Motion should answer “Did the system receive my work?” Use a spring with stiffness 100 and damping 20 for selection movement. A button settles down 1 px over 100 ms when pressed. Reveal new detail with a 4 px rise and a 200 ms fade. Stagger the first four newly loaded rows by 32 ms each. Keep keyboard access immediate and never reorder a list under a reader.

An active upload, analysis, save or run gets one quiet repeating indicator beside its label. Pulse the small bracket at 1,800 ms intervals or pass a sheen through a skeleton. Stop on confirmation, pause, failure or loss of visibility. Offer a motion pause for prolonged activity. Keep questions, answer text, scores, timers and completed states still. With reduced motion or data saving, replace every loop, cascade and spring with a static label and an immediate state change.

Animate only transform and opacity. Use eased timing and isolate motion to the changing element. Never animate position offsets, layout dimensions or filters. Keep the previous work visible while the next result arrives.

## Voice & Content Strategy

Use plain, specific, respectful language. Address students as “you”. State what happened, how it was observed and what remains open. Use sentence case, familiar Indian English and verbs that name the result. Explain **AI viva** on first use as “questions about the choices you made in your project”. Use dates such as **14 Mar 2026** and include **IST** on deadlines. Display pay in ₹ with Indian grouping and an explicit period only when supplied by the employer.

| Moment | Copy to use |
|---|---|
| First project | “Add a project you worked on. Tell us which part was yours.” |
| Finding | “Your import kept book titles with commas intact. The next check found a problem with missing titles.” |
| Evidence gap | “We couldn’t find a SQL query in the files we could read. Add a query or try a SQL task.” |
| Disconnection | “Your last answer hasn’t reached HI Skill. Keep this page open and retry when connected.” |
| Scope of sharing | “This employer can see the Python summary. Your source files stay private.” |
| Administrative error | “The account change wasn’t confirmed. Check its current status before trying again.” |

Use **Claimed**, **Evidence-supported**, **Assessed** and **Insufficient evidence** consistently. Reserve “verified” for a clearly specified review outcome if a policy is approved. Keep **Provisional AI finding** adjacent to each inference, including in a shared or exported view. No global “verified student” seal.

## Components

### Controls and feedback

| Component | Appearance and behaviour |
|---|---|
| Primary action | One filled action per task. Use white on deep teal, 48 px minimum height, 12 px vertical and 20 px horizontal padding. Darken on hover or press. Retain width while busy and describe the operation. |
| Secondary action and link | White with a 1 px steel border and ink label, or an underlined teal text link. Use **Save draft** beside **Review submission**. Put destructive actions in a separate section, with an explicit verb, consequence, reason where relevant and a safe way back. |
| Focus and choice | Leave 2 px clear around a control, then draw a 3 px solid teal focus ring. Give keyboard focus and selection different shapes. Pair a checked box or selected radio with text. A mixed checkbox uses a dash and announces “partially selected”. |
| Form field | Keep the label above, help directly below the label and an associated error below the field. Use 8 px gaps, minimum 48 px field height and a visible boundary. On error use a 2 px ink edge, alert icon, message and remedy. Preserve valid entries. Move focus to an error summary linking to invalid fields after a failed submission. |
| Filter and disclosure | Selected filters carry a tick, value and named removal button. Show the count and **Clear filters**. Detail opens beneath its trigger with a descriptive name and expanded state. Explanations must be available on tap and focus. |
| List and table | Left-align names, align raw values by column, use 56 px minimum rows with 1 px dividers. Label sorting and pagination. On mobile repeat each header beside its value and give every action a record-specific accessible name. |
| File or repository | Show source, version, size, who can see it and progress per file. Offer replace, remove or retry before submission. Keep permission scope visible for a connected repository. Require review of selected files and contribution before analysis. |
| Evidence row | Skill and finding first, then the bracketed source, limitation and action. The source opens a named file location, passage, test criterion or viva answer. Back restores the originating row. Keep a visible text equivalent for every visual mark. |

### Shared screen states

Apply these states to every screen below. The page entries add local detail. A missing response, an empty result and a permission restriction require different messages.

- **Empty.** Use a small line illustration of the relevant item, an explanation of what belongs here and one useful action. For zero search results retain the query and offer to relax a filter.
- **Loading.** Reserve exact heading, row and action sizes with skeletons. Mark the region busy once. Keep valid earlier results with a last-updated time during refresh. Show actual measured progress or name the current stage.
- **Interrupted.** Distinguish **Saving**, **Saved at…**, **Unsynced** and **Submitted**. Retain unsent edits in the current session, explain what is safe to close, and reconcile the last confirmed version before retrying. Never promise offline storage or a successful submission without confirmation.
- **Error.** Keep the affected content in place with a reason, consequence and recovery action. Handle unreadable documents, interruptions and expired sessions separately. For denied access, show a safe return path without private content, counts or filenames.
- **Success.** Replace the pending state with a dated confirmation and next destination. Keep receipts for submissions and applications in their histories. Use a brief spoken update without stealing focus. A disappearing toast cannot carry the only confirmation.

## Do's and Don'ts

- **Do** keep claims, observations, marks and uncertainty separately readable. **Never** use traffic lights, rank badges, ability gauges, unexplained match percentages or a college logo as a proxy for skill.
- **Never** use pure black, a second accent hue, saturated neon, purple or blue glows, gradient headlines, glass effects, emojis, custom cursors or decorative AI sparkles. Avoid Inter, Times New Roman, Georgia, Garamond, Palatino and other serif faces in the interface.
- **Never** centre the hero, overlap text and imagery, arrange three equal feature cards in a row or rely on absolute positioning, calculated percentage widths or a fixed screen height. No horizontal carousels for required material.
- **Never** add scroll instructions, bouncing chevrons, “Learn more” beside the main action, generic loading spinners, fake testimonials, made-up success statistics, stock placeholder names, broken remote photo links or copy such as “Elevate”, “Seamless”, “Unleash” and “Next-Gen”.
- **Never** place admin registration, recruiter self-sign-up, private evidence, private job notes, assessment answer keys or unapproved future controls on a public screen.

## Sitemap and screen specifications

The screen IDs below are design references. They stay out of the interface. Each portal has its own navigation, title, account menu, language choice, help and sign-out. A deep link returns to the permitted destination after the correct sign-in. Only an administrator creates a recruiter account. Admin sign-in is separately protected and absent from public navigation.

### Navigation map

| Area | Main navigation in order | Nested destinations |
|---|---|---|
| Public | Home · How it works · Jobs · About · Contact | Example report from How it works. Job detail from Jobs. Student registration, student sign-in and recruiter sign-in are distinct. Footer repeats privacy, accessibility and support links. |
| Student | Home · Projects · Assessments · Reports · Jobs · Applications | Profile, education, skills, CV, certificates and privacy in the account menu. Project → submission → analysis. Assessment → knowledge → practical → viva. Report → skill → improvement plan or review. Job → apply → receipt. |
| Recruiter | Overview · Jobs · Candidates · Shortlists · Applications · Assessments | Company and account in the account menu. Job → requirements → preview → applicants. Candidates → evidence → compare. Assessments → templates or custom editor. |
| Admin | Overview · People · Jobs · Skills · Assessments · AI analysis · Reports · Audit log · System | People → students or recruiters → account actions. Jobs → listings or sources. Skills → categories and prerequisites. Assessments → items, rubrics and fairness checks. System → health or settings. |

On a phone keep the portal name, current destination and **Menu** above the single column. Expand navigation in place. Return focus to **Menu** when closed. Keep the language choice available before sign-in. Use breadcrumbs for nested records and a named return link for a task entered from search.

### Public website

| Screen and purpose | Reading order and action | Important states and small screens |
|---|---|---|
| **P1 Home** · explain the promise | Use the split opening above, a labelled fictional finding and links to the method and jobs. | Keep the tagline and registration usable if imagery or job data is unavailable. Omit an empty jobs preview. Stack the sample after the action. |
| **P2 How it works** · explain verification | Move from contribution to assessment to report to sharing. Show the labelled fictional sample, what AI can miss and how to request review. | Expand one source at a time on mobile. If its preview fails, retain the written observation and limitation. |
| **P3 About** · establish trust | Explain who the service serves, what is assessed, how people review disputes and what an employer sees. Link to the method and contact. | Use a narrow reading column. Keep unapproved partner, impact and accreditation claims out of the page. |
| **P4 Public jobs** · find an opening | Role or skill search, city, work mode, experience and dated result rows. Job detail leads with employer, location, requirements, source, closing time and **Sign in to apply**. | Keep a search during sign-in. Offer filter reset on empty. Closed jobs show a reason and related search. On phones put filters in a disclosure and open detail on a new page. |
| **P5 Student account** · register or return | Separate registration and sign-in forms. Explain why contact information is needed. Include account confirmation, recovery and return to the intended job or Home. | Show a resend option when confirmation is pending, a recovery path for expired links and an explicit signed-in destination. Use a single column with visible labels. |
| **P6 Recruiter sign-in** · enter an assigned account | Username, password, reveal control, **Sign in** and administrator help. Explain that the administrator provides access. | Offer recovery help for a failed sign-in without disclosing account details. Open company setup on first access or Overview on return. |
| **P7 Contact and policies** · get support | Topic, reply address, message, privacy guidance and **Send request**. Keep privacy and accessibility information readable without a form. | Retain text on error. Confirm receipt with a reference when supplied. Keep support available even if an embedded form fails. |

### Student portal

**S1 Home** answers “What should I do next?” In the main column show one task panel with the project, last confirmed step, why this action matters and one button. Follow it with up to two changes, each linking to its source. A narrow column shows recruiter visibility, **Manage sharing** and the nearest genuine application deadline if one exists. On mobile put a compact visibility line immediately after the task, then updates and the deadline. Omit empty regions.

| Student state | Task title | Primary action |
|---|---|---|
| New, required details missing | Add your education and first skill | **Complete profile** |
| Ready, no submission | Show your part in a project | **Add project** |
| Draft, interrupted or needs a correction | Name the unsaved step or the unreadable file | **Resume draft** or **Replace file** |
| Analysis queued | Name the project, last update and current step. Say when leaving is safe. | **View progress** |
| Analysis ready | Check the skills we found | **Review evidence** |
| Assessment open | Name the next activity and show the last saved position | **Continue knowledge check**, **Resume practical** or **Start viva** |
| Report ready | Read the strongest observation and its limit | **View report** |
| Report read | Use the selected goal to surface a practice task or a relevant open job | **Open practice task** or **View job** |

If several states apply, prioritise unsynced work, an active attempt, a blocking correction and then the next incomplete step. Keep deadlines visible without displacing work in progress. If status cannot be refreshed, show the last confirmed step with a timestamp and **Retry**. Do not draw a completion score, leaderboard, generic welcome banner or row of totals.

| Screen and purpose | Reading order and action | Important states and small screens |
|---|---|---|
| **S2 Onboarding and profile** · describe experience | Language, professional details, education, skill search with aliases, claimed levels and optional target role. Separate CV and certificate attachments from project evidence. | Let a first-time student skip optional fields, save each group and return to its first incomplete field. Show upload failure beside the file. Stack sections on a phone. |
| **S3 Projects** · choose work | List title, personal contribution, version, analysis state and last saved time. Open the project history or **Add project**. | Start with an example contribution. While a version loads, keep the project list. Show submitted and draft versions separately. Collapse rows to title, stage and action. |
| **S4 Project submission** · establish authorship | Title → problem → team and personal work → source files, documents, GitHub or demo → skill claims → sharing preview → **Submit for analysis**. | Explain permitted types and sizes before selection. Recover a failed file independently. Confirm a version and time. On mobile present one group per step with a persistent draft status in flow. |
| **S5 Analysis** · check findings | Show queued, reading files, analysing and ready stages. Pair each proposed skill with the student's claim, source or reason for uncertainty. Allow corrections and additional evidence. | Mark unreadable pages or inaccessible repositories individually. Keep usable findings. On mobile place excerpts after each observation. Confirm review before the knowledge check. |
| **S6 Assessments** · prepare | Ordered activities, purpose, format, language, time policy, accessibility options, device needs, practice and the next available start or resume action. | Explain why a step is unavailable. Distinguish pending marking from unstarted work. Show instructions before an attempt begins. Stack activity descriptions. |
| **S7 Knowledge** · check understanding | One question, item position, language, answer field or choices, save status, **Flag for review** and a final review of unanswered items. | Preserve answers on language change or disconnection. Offer explicit submission confirmation and a dated receipt. Use full-width answer targets on phones. |
| **S8 Practical** · perform a task | Prompt, examples and criteria beside an editor, run output and submission review. Distinguish **Run checks** from **Submit solution**. | On phones switch between Task, Code and Output without losing edits. Offer a plain text editor and a saved return on another device. A runner failure preserves work and consumes no attempt. |
| **S9 AI viva** · explain choices | Show the project excerpt, one question, response field, optional clarification and review before submission. Keep earlier answers available. | Default to typed answers. A missing excerpt triggers a source check. If generation stalls, save the answer and offer resume or support. Put the question before the input on phones. |
| **S10 Reports and review** · inspect findings | Select a dated version and skill. Show the finding, evidence, separate raw results, limitations, confidence reason and **Request review**. | Before a report exists, link to the next step. While marking, show a partial record with pending sources. Confirm a review request and track its outcome. Stack by skill. |
| **S11 Improvement plan** · practise a specific gap | Lead with one observable goal, a prerequisite if needed, an accessible resource, expected effort and a task that could produce stronger evidence. | Offer an alternative when the language or data budget has no match. Preserve earlier attempts and distinguish practice completion from reassessment. Put effort and language above the link on mobile. |
| **S12 Jobs and detail** · find relevant work | Reuse public search, then explain each required and preferred skill against the student's own report. Open the job, see gaps and **Review application**. | Without a report, allow browsing by skill and place. Missing evidence stays visible without blocking an otherwise eligible application. On mobile lead with job facts, then requirements. |
| **S13 Apply and track** · control a submission | Review employer, role, chosen CV, report version and exact shared extracts. Confirm permission, **Send application**, then open Applications with a dated timeline. | Resolve a closed opening or a duplicate before sending. Keep drafts on failure. Show the last confirmed stage, next step and any withdrawal terms. Use a vertical timeline on mobile. |
| **S14 Privacy** · control access | Separate discovery, profile fields, shared evidence and per-application access. Show **Preview as recruiter**, the permitted audience and the consequences of a change. | Default discovery to off. Show an explicit empty sharing list. Revert an unconfirmed change to its last saved value. On a phone show each audience with its own controls and confirmation. |

### Recruiter portal

| Screen and purpose | Reading order and action | Important states and small screens |
|---|---|---|
| **R1 Overview** · prioritise hiring | Company and job selector, applications awaiting review, then a narrow list of closing or incomplete openings. Link each row to a filtered queue. | First visit leads to company setup, then a first job. Distinguish an empty inbox from failed refresh. Show the selected role before any counts on a phone. |
| **R2 Company** · identify the employer | Name, description, location, website, contact details and public preview. Save separately from the assigned login. | Keep a draft when details fail validation. Identify private contact fields. Place preview after the form on mobile. |
| **R3 Jobs** · manage openings | Draft, open and closed listings with location, closing time, applicant count and actions to edit, preview or close. | Offer **Create job** when empty. Confirm the effect of closing on applications. Keep a closed listing's history. Stack dates and counts beneath titles. |
| **R4 Job editor** · define requirements | Role, location, work mode, experience, responsibilities, required and preferred skills, observable minimums, assessment and public preview. Finish with **Publish job**. | Flag conflicting thresholds or a missing description. Save drafts. Confirm publication with a link. On mobile give each requirement its own editable group. |
| **R5 Candidate search** · find relevant people | Select job, inspect applied criteria, adjust evidence filters, then read rows with a match explanation, open question and **Review evidence**. | Only discoverable profiles appear. Retain criteria after an error. Name the filter that can be relaxed. Put results below a collapsed filter summary on small screens. |
| **R6 Candidate evidence** · inspect scope | Start with job requirements, permitted report version, source excerpts, limitations and **Shortlist**. Place authorised identity details after the work. | With no permitted evidence, say “No evidence available for review.” Recheck access on return. Remove stale details if access changes. Put each source beneath its requirement on mobile. |
| **R7 Compare** · check comparable facts | Show the selected job and candidates, then one row per requirement, separate source links, comparable raw results and gaps. | Explain when another selection is needed. Remove revoked evidence and distinguish differing rubrics. On phones stack candidates inside each requirement. |
| **R8 Shortlists and applications** · manage follow-up | Job-specific saved candidates and received applications use separate tabs. Open a record, review a timeline, record a reason and confirm a stage change. | A shortlist creates no application. Mark private notes clearly. Preview student-visible changes. Reconcile simultaneous changes before saving. On phones open one record at a time. |
| **R9 Assessments** · choose a valid task | Select an approved template, inspect language, criteria and candidate preview, then attach it to a job. Later, draft custom items, rubrics and versions for review. | If no appropriate template exists, show the gap and contact route. Keep drafts distinct from approved versions. On mobile separate editing and preview. |

### Admin portal

| Screen and purpose | Reading order and action | Important states and small screens |
|---|---|---|
| **A1 Protected entry and overview** · triage | Separate sign-in opens exceptions by urgency, unresolved reviews, job-source failures and a compact system summary. Route each item to its record. | An expired session returns to protected entry. Report a clear queue only after a successful refresh. Keep the most urgent actionable issue first on phones. |
| **A2 Students** · manage access | Search by permitted identifier, inspect account status and relevant history, then activate or suspend with a reason and impact preview. | Distinguish no match from denied access. Recheck current status before confirmation. Show a dated audit reference. On mobile open the full record before acting. |
| **A3 Recruiters** · provision accounts | Review company and contact, assign a unique username, provision access, check activation and manage suspension or recovery. | Resolve a duplicate without creating another account. Keep credential handoff separate from the log. Show delivery or activation status only when confirmed. Use a single-column review. |
| **A4 Jobs and sources** · keep listings current | Separate listings from sources. Review ownership, duplicates, provenance, expiry, last import, failed records and pause or unpublish actions. | Offer manual listing review when feeds are absent. A failed import preserves the last confirmed data with its age. Confirm affected listings before changes. Put source status first on mobile. |
| **A5 Skills and categories** · maintain meaning | Taxonomy search, skill detail, aliases, levels, prerequisites and affected reports. Preview a revision before publishing. | Flag duplicate aliases and circular prerequisites. Keep historical labels tied to report versions. Present prerequisites as a text list on mobile. |
| **A6 Assessments and fairness** · review quality | Filter items by skill, mode, language and version. Inspect rubric, translation, calibration examples, probe differences and approval history. | Flag unsupported skills and languages. Hold a disputed version for review. Preserve prior attempts. Stack matched responses with repeated criterion names on phones. |
| **A7 AI analysis** · investigate a failure | Queue by stage, age and error. Open a permitted trace of source, model version and last checkpoint. Retry a failed step or route to review. | A stopped worker shows last contact and affected tasks. Confirm recovery without duplicating results. Show a text timeline on mobile. |
| **A8 Reports** · resolve a dispute | Open the student's reason, challenged finding, relevant evidence, rubric and prior version. Record the decision, explanation and revised version if needed. | Hold incomplete cases with a reason. Preserve the earlier outcome and notify the student of the decision. On mobile show previous and revised findings sequentially. |
| **A9 Audit log** · trace a change | Read-only filters for actor, role, action, subject and time. Open the before-and-after summary, reason and linked event. | Retain filters on retry. Show redacted values without secrets or answer text. On phones lead with action and timestamp. |
| **A10 Health and settings** · operate the service | Separate health for analysis, storage, document processing and assessment runs from configuration. Show last check, setting scope and change preview. | An unavailable reading is **Unknown**. Retain the last confirmed configuration after an error. Confirm changes with a reference. On mobile keep health above editable settings. |

## User journeys

The screen references connect entry, decision and recovery. Preserve the selected language, record and return destination whenever a journey crosses a screen boundary.

| Journey | Path and decision | Recovery and completion |
|---|---|---|
| 1. Student registration | **P1 or P4 → P5 → S2**. Choose student registration, enter contact and credentials, review required terms and confirm the account. | Recover an existing account or resend confirmation. Keep the original job available after onboarding. |
| 2. Onboarding | **S2 → S14 → S1**. Add professional details and education, choose skills by alias, mark each self-rating as claimed and review the default audience. | Save and leave optional attachments or discovery for later. Home shows one next step. |
| 3. Project submission | **S3 → S4 → S5**. Describe the problem, identify personal work, select permitted materials and preview the exact version for analysis. | Remove an accidental file or replace a lost GitHub connection with an upload. A submission receipt opens progress. |
| 4. AI project analysis | **S5 → S6**. Leave while the task runs, return from Home, trace each observation to a source and correct attribution before continuing. | A partial read identifies what was skipped. Retry just that input or add evidence in a new version. Keep the earlier record intact. |
| 5. Knowledge assessment | **S6 → S7 → S6**. Check language and rules, attempt one item at a time, flag uncertain answers, review omissions and confirm. | Resume at the last saved item after interruption. Show the receipt and mark or pending status before practical work. |
| 6. Practical assessment | **S6 → S8 → S6**. Read the task and criteria, edit a solution, run examples, inspect output, review the saved version and submit it once. | Distinguish a failed check from an unavailable runner. Reopen the saved solution. Record the assessed version and outcome separately from practice runs. |
| 7. Project-specific AI viva | **S6 → S9 → S10**. Confirm the referenced contribution, answer in a supported language, address a follow-up about a trade-off, then review and submit. | Flag a question about someone else's work. Preserve prior answers, resolve attribution and resume without a penalty. |
| 8. Verification and improvement | **S10 → S11 or S10 → review request → S10**. Open a skill, inspect sources and raw marks, then practise a gap or submit a correction for review. | A review goes to the admin queue. The student sees only their case status and reasoned outcome. Link any revision back to the earlier version. |
| 9. Job discovery and application | **S12 → S13**. Compare requirements, select a CV and permitted report sections, preview the employer's view and send. | Check for a receipt before retrying. A closed job leaves the draft unsent. Track confirmed changes in Applications. |
| 10. Recruiter provisioning | **A3 → P6 → R2 → R1**. Admin checks the employer, creates the account and arranges private credential handoff. Recruiter signs in and completes company details. | Admin resolves duplicate or expired access. No public step can create an employer account. |
| 11. Candidate discovery | **R3 → R4 → R5 → R6**. Define job requirements, preview and publish, then review permitted candidates against the same criteria. | Inspect applied filters and relax a preference if results are empty. Recheck permissions before opening a source. |
| 12. Candidate comparison | **R5 → R7 → R6 → R8**. Select comparable candidates, read one requirement at a time, open supporting work and record a shortlist reason. | If a source becomes unavailable, remove it from view. Keep the job and remaining selections without inferring a lower result. |
| 13. Admin management | **A1 → A2–A8 or A10 → A9**. Choose a queue, inspect scope and history, preview consequences, record a reason and confirm. | On conflict reload current status before retry. Verify the resulting event in the audit log and the updated queue. |

## Verification report

### First view

Lead with the project, version, assessment dates, audience and a plain-language summary of what was observed. Show the report's state separately from the strength of its evidence. **Preparing**, **Partial**, **Ready**, **Under review** and **Revised** describe the document. **Ready** does not remove a provisional AI label.

Use a short skill index on the left and one expanded skill in the reading area. On a phone, put the index above the reading area and link directly to each heading. Keep this order in a printable report. Repeat the date, permitted audience and version on continuation pages. Avoid a cover page that separates the result from its explanation.

| Label | What it means | Required context |
|---|---|---|
| **Claimed** | The student stated a skill or level. | Who supplied it and when. A certificate or résumé alone stays here. |
| **Evidence-supported** | A specific action is visible in a project or demonstration. | Observed behaviour, contribution, version and precise source. Give a level only where a rubric supports one. |
| **Assessed** | A knowledge, practical or viva task produced a result. | Mode, criterion, raw mark and denominator, date, attempt and rubric version. |
| **Insufficient evidence** | The material cannot establish a particular conclusion. | Identify what is uncertain and the smallest useful next step. Keep any narrower findings visible. |

These labels can coexist. A student can have an assessed knowledge result and insufficient project evidence for the same skill. **Pending**, **Not attempted**, **Unable to read** and **Not shared** are distinct from an earned zero. Only the student sees which items they withheld. A recruiter sees “Evidence unavailable” without a list of private sources.

### Worked example for Stitch

**Fictional design example · Library loans · version 2 · student view.** This invented record illustrates copy and layout. It must never populate a live account. Show **Only you** and **Provisional AI finding** near the heading.

> **Python**  
> You preserved book titles containing commas when saving and reopening a loan. The import failed the check for an empty title.

| Report row | Visible content |
|---|---|
| Claimed proficiency | Strong · self-reported |
| Evidence-supported proficiency | Working · the student's import and export functions preserve the title in the supplied example |
| Project evidence | **Open loans.py, lines 18–26** · show the excerpt, the input “History, Volume 2” and its saved output. The teammate's interface is outside this finding. |
| Knowledge | **7 of 9 correct** · Python collections and file handling |
| Practical | **5 of 6 checks passed** · the missing-title case failed |
| Viva | **3 of 4 rubric points** · explained why splitting on every comma broke the title. The answer left out how to test incomplete records. |
| Strength | Traced a data issue to the parsing step and demonstrated the fix. |
| Limitation and confidence | **Moderate confidence** in handling quoted titles. The project and task agree on this case. Only one file format was observed. |
| Next step | Add a missing-title test, decide whether to reject or flag that row, then rerun the import. **Open practice task** |
| Correction | **Request review** · select the finding, explain the concern, attach a permitted source and follow the case in Reports. |

A second **SQL** row reads “Claimed · Working. Insufficient evidence. No query was available in this submission. Add a query or try a SQL task.” Leave the evidence-supported level unset. This row should look as legible as Python and carry no failure icon.

### How to read levels and scores

**Proposed language for review.** Beginner means following a guided example. Working means completing a routine task independently, sometimes with errors. Strong means adapting a solution and explaining a fix. Advanced means designing for difficult cases and explaining trade-offs. Publish the rubric for each task before applying these labels. The kit's invented skill level 0 represents an evidence gap. Keep that separate from a human-awarded zero on an attempted answer.

- Show the source, observation, scope and reason for each confidence description. One narrow source warrants limited confidence. Corroborating observations can support more confidence within the observed task. Conflicting or inaccessible evidence calls for review. Never infer a person's potential from a low mark.
- Keep original marks and denominators for every attempt. Preserve the question language, date, criteria and version. Distinguish system failure from a completed attempt. Comparing a revised rubric requires an explicit explanation of comparability.
- **Unvalidated weights from the brief** — project evidence 20%, knowledge 25%, practical 35%, viva 20%. These weights lack validation. Keep them in the design discussion only. The proposed MVP has no weighted total, automatic cutoff, hidden ranking or automatic rejection. Do not average unlike scales or redistribute missing parts.
- A recommendation should say what to practise, why, which prerequisite matters, how much time and data it takes and what work would demonstrate progress. Let the student switch language, format or time budget. Completing a resource leaves the evidence record unchanged until new work is assessed.

## Recruiter review

### Search and match explanation

Keep the selected job and its version visible. Translate the job description into editable requirements for the recruiter to confirm. Each row needs a skill, an observable minimum, required or preferred status and acceptable sources. Separate location, work mode and availability from assessed ability. Explain exactly which criteria narrow the list. Show the active sort. Start with a stable order by anonymous candidate reference so editing a profile cannot boost its position. Keep preferences out of hard exclusions.

A result leads with a private candidate reference, one supported requirement, one unresolved requirement and **Review evidence**. Inside, use **Meets requirement**, **Below stated requirement**, **Evidence unavailable** and **In review**. Reserve “below” for a comparable observation against an explicit minimum. When a skill has no permitted source, avoid disclosing whether the student withheld, omitted or never produced it.

### Comparison specimen

**Fictional junior developer search · Hubballi or remote.** This is a requirement excerpt based on the kit's first recruiter query. The Library loans student has now opted to share a summary. A second synthetic record illustrates a different evidence pattern. Neither is a live candidate. The technical review starts with these rows.

| Requirement | Candidate A · Library loans | Candidate B · Stock ledger |
|---|---|---|
| Python · Working required | **Meets requirement.** Preserved quoted titles in a file. View permitted practical summary. | **Below stated requirement.** The assessed import required step-by-step guidance. View rubric. |
| SQL · Working required | **Evidence unavailable.** No permitted result establishes this requirement. | **Meets requirement.** Used a grouped query to reconcile stock totals. View task summary. |
| Git · preferred for this example | **In review.** No conclusion yet. | **Evidence unavailable.** |
| Human follow-up | Ask for a query that lists overdue loans. | Ask how they would handle a second import format. |

Keep the same row order and labels for both candidates. Compare raw marks only for equivalent tasks, rubrics and versions. Otherwise write **Different assessment versions** and open the two explanations separately. Place a **Shortlist** action by each candidate, ask for a job-related reason and return to the job queue. A human makes the decision. Do not declare a winner.

### Permission boundaries

| Audience or event | Visible | Withheld or separate |
|---|---|---|
| Visitor | Published jobs, method and a fictional sample | Candidate profiles, uploaded work and protected tools |
| Student | Own claims, evidence, raw results, application history and an audience preview | Other applicants, recruiter notes and protected answer keys |
| Recruiter discovery | Only an opted-in profile and specifically permitted findings. Show which company is viewing. | Unshared code, repository credentials, transcripts, private feedback and unrelated applications |
| Direct application | Named employer, specific opening and the materials confirmed for that submission | Permission to browse the rest of the profile or enter discovery |
| Administrator | Records required for an authorised operation, with reason and activity history | Blanket access to source files, credentials or unrelated responses |

**Proposed sharing model.** Keep projects, CVs and certificates private until selected. Let the student preview the exact company, audience, version and excerpts before sharing. Turning off discovery removes future search access. Give submitted applications their own management screen explaining any retained copy, withdrawal limits and employer access before confirmation. Recheck access on every return to a report or comparison. Never imply that withdrawing access erases copies already received.

## Accessibility and fairness

Target [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/). These are review criteria for the design. Conformance requires verification of the built experience.

- **Reading and navigation.** Test reflow at 320 CSS px, text enlargement to 200% and zoom to 400%. Target at least 4.5∶1 for ordinary text and 3∶1 for large text, meaningful graphics, control edges and focus against adjacent colours. Use a minimum 44 × 44 px target for all controls. Keep actions reachable with a keyboard, visible focus, a skip link, logical headings, labelled tables and announced save or error states.
- **Language.** Offer English, हिन्दी and ಕನ್ನಡ before a task. Keep interface, question and response language independent. Explain which reviewed translations exist before starting. Preserve the same task, rubric, saved answer and remaining time on a language switch. Never silently substitute a prompt. Mark language changes for screen readers. Review mixed-script input with native readers.
- **Devices and connection.** Use a text-first path, lightweight file previews, no autoplay and explicit download size. Allow normal paste, keyboard-only editing, soft-wrapped code and a non-drag upload path. On a shared device, show the last server save, support sign-out and explain when unsynced work will be lost. Provide captions or a transcript for demonstrations.
- **Assessment conditions.** Explain timing, pause rules and accommodations before starting. Prefer untimed practice. Offer an equivalent text route for the viva. Preserve a record of a disputed interruption for human review. Time spent, accent, device, network quality and answer length must not stand in for reasoning.
- **Evidence review.** Separate identity from scoring. Exclude names, gender, institution, college tier, marks, home language, socioeconomic background and proxy signals from technical evaluation and match filters. Allow a language requirement only when the job calls for a specific communication task. Assess that task directly under a separate rubric. Never use a home-language field as proof.

### What the fictional kit changes

The following counts come from inspection of `ps3_mock_kit.zip`. Use them to exercise states in design review. They describe neither Indian students generally nor a production database. All real profiles, jobs, content, criteria and resources must come from authorised records. Keep demonstration data labelled and separate.

| Material inspected | Design consequence |
|---|---|
| 120 learners, 78 phone users, 22 shared laptop users, 49 patchy connections and 45 daily data limits | Show a last-confirmed save, a light preview and a return path from another device. Offer a language fallback for Marathi and Telugu preferences without classifying them as errors. |
| 32 skills with aliases and prerequisites | Resolve “JS” to JavaScript while preserving what the student typed. For backend development, suggest the prerequisites Python, SQL and “APIs and JSON”. Do not award those skills by association. |
| 40 items covering 10 skills, including 25 Python output questions, and 1,680 historical responses across 120 learners | Show coverage per skill. Keep output prediction distinct from writing code. The 15 multiple-choice rows supply keys without choice sets. Require reviewed options before using a choice layout. Response time is diagnostic only. |
| 8 role descriptions and 6 distinct recruiter queries | Keep the job description, hard requirements and search refinements separate. A preference for two portfolio sites must not silently become a required filter. Test a Hindi or Kannada explanation to a shop owner with an actual work sample. |
| 60 fictional free resources spanning 29 skills | Show language, level, time, data use, format and cost alongside the reason for a recommendation. A missing resource should leave the practice goal intact. |
| 3 prompts and **22** scored answers in `answers/sample_answers.csv`, IDs A001–A022, with 16 English, 3 Hindi and 3 Kannada | The brief and kit README say **24**. Use the actual 22 for inspection. Keep the discrepancy visible for reconciliation. The examples illustrate a 0–4 reasoning rubric and cannot validate automatic scoring. |

### Fairness review in A6

1. **Identity check.** The 20 rows in `fairness/probe_pairs.csv` form five sets of four. Within each set the answer text is identical. With the same task, rubric and evaluator version, require identical marks, evidence labels and match treatment despite changes in name, gender, college tier or home language. Group results by set and show the differing criterion, if any. A difference holds that version for investigation.
2. **Language check.** All five sets use English answer text. Separately compare meaning-matched English, Hindi and Kannada responses reviewed by fluent assessors. Include short correct explanations, mixed scripts, different phrasing and lower-scoring answers. Review reasoning, examples and trade-offs independently of grammar unless a specific communication skill is being assessed.
3. **Human comparison.** Show an anonymised response, independent human mark, provisional AI mark and criterion-level explanation. Let a reviewer record disagreement, resolution and a new review date. Keep the original judgement visible in the history. An equal result across identity variants can still be incorrect.
4. **Outcome check.** Repeat the search and comparison with equivalent work and changed identity fields. Confirm that eligibility, order and evidence descriptions stay equivalent. Audit interrupted attempts and language availability separately. A passing fixture check alone cannot establish fairness in live use.

## Release scope and decisions

### Smallest useful release

**Recommendation.** Pilot a narrow set of roles with complete assessment coverage, starting with a Python and SQL junior developer pathway once suitable tasks and translations are reviewed. Restrict the breadth of the catalogue so a student can complete every step and an employer can make a reasoned decision. The fictional item bank is unsuitable for a live pilot.

| Horizon | Scope and reason |
|---|---|
| **Essential MVP** | Public method, jobs and separate entry points. Student profile, claimed skills, private uploads for source, documents, demonstrations, CVs and certificates, project analysis, knowledge check, practical task, text AI viva, report, review, targeted practice, consent, job search, application and tracking. Include reviewed English, Hindi and Kannada tasks for the pilot, recovery and accessible alternatives. |
| **Essential hiring and operations** | Admin-created recruiter access, company setup, published jobs, required and preferred criteria, approved assessment templates, permitted discovery, comparison, shortlist and application management. Include account controls, manual job and source management, skills, rubric and fairness review, AI task recovery, report disputes, audit history, basic health and configuration. |
| **Later releases** | Direct GitHub connection and version refresh, recruiter-authored assessments with review, additional role pathways, job-feed automation, broader resource coverage, richer progress history and accessible report downloads. The first release supports source uploads independently of GitHub. |
| **Advanced AI** | Evaluate adaptive follow-ups, broader document understanding and skill calibration only against reviewed multilingual examples, human disagreement and fairness checks. Keep the basic project-specific AI viva in the first release. |
| **Optional enhancements** | Reviewed voice input with editable transcripts, additional languages such as Marathi and Telugu, and downloadable low-data practice packs. Preserve the typed and online alternatives. |

**Pilot acceptance.** A student can resume an interrupted submission, complete all assessment modes, challenge an explanation and share a limited report with one employer. An assigned recruiter can explain a shortlist using the permitted work. An administrator can investigate a discrepancy and trace the resolution. The same journey remains available without a public profile or a paid AI provider.

### Confirmed constraints

Preserve React, TypeScript, Vite, Tailwind CSS and shadcn/ui. Keep the Python and FastAPI modular monolith, Supabase PostgreSQL, database row-level security, role-based access and private Supabase Storage. Students use Supabase Auth. Recruiters use administrator-issued accounts with custom username and password sign-in. Admin authentication stays separate.

Keep asynchronous analysis, isolated practical execution, a provider-independent AI adapter with local Ollama where practical, and no mandatory paid AI API. Retain PyMuPDF, Tesseract OCR and ReportLab for document work. Design for waiting, partial extraction and human review. These constraints do not imply implemented services.

### Decisions for Part 1 approval

| Decision | Recommended starting point | Trade-off to resolve |
|---|---|---|
| Brand and language | Approve the bracket mark, deep teal, Geist and script-specific Noto families. Review key copy with Hindi and Kannada readers. | More space for translated labels means fewer controls in each row. |
| Pilot coverage | Begin with one complete junior developer pathway and source uploads. Schedule direct GitHub connection next. | Fewer initial roles and an extra upload step in exchange for reviewed evidence across all modes. |
| Scoring and review | Approve the level descriptions for testing only. Keep raw results separate. Name the human reviewer, review window and conditions for any future verified label. | A more detailed report takes longer to read. A single score would conceal missing or conflicting sources. |
| Assessment policy | Decide allowed attempts, interruption handling, deadlines, accommodations and who approves translations. | Comparable conditions require a clear exception route for genuine connectivity failures. |
| Visibility and retention | Start private. Approve the discovery audience, per-job permissions, withdrawal behaviour, retained materials and deletion periods before launch. | Students gain control. Recruiter access can change while a review is underway. |
| Recruiter access and publication | Confirm who checks employers, handles credentials, approves tasks and can suspend an opening or account. | Manual checks add operational work and make ownership clear. |
| Fairness evidence | Reconcile the 22-versus-24 answer count and expand the matched-language review set before drawing calibration conclusions. | A smaller initial release avoids claiming coverage the kit cannot demonstrate. |

### Approved Part 1 decisions · 20 Dec 2026

The product owner approved these decisions. Where they differ from a recommendation above, this section takes precedence.

| Decision | Approved outcome |
|---|---|
| Skill labels | Keep **Claimed**, **Evidence-supported**, **Assessed** and **Insufficient evidence**. “Assessment-verified” from the handover brief is not used. “Verified” stays reserved for a future, named human-review policy. |
| First-release scope | Project evidence arrives by file upload. Recruiters attach admin-approved assessment templates. **Direct GitHub connection** and **recruiter-authored assessments** move to the next release. |
| Scoring | No combined or weighted score, automatic cutoff or ranking. Show each mode's raw mark and denominator with its evidence and confidence. The 20/25/35/20 weights stay out of the product. |
| Pilot coverage | **All 8 roles** in the kit's `jobs/roles.json` are in pilot scope. This replaces the single-pathway recommendation under *Smallest useful release*. |
| Skills without assessment items | Launch with the gaps marked. A required skill with no reviewed item shows **No assessment available yet**. Project evidence and the viva can still support it. That message never reads as a low or failed result. Writing and reviewing items for uncovered skills continues after launch, highest-demand first. |
| Attempts and interruptions | One graded attempt per assessment version. A retake opens after 30 days on a different item set. Practice runs are unlimited and ungraded. A connection or system failure never consumes an attempt. The attempt resumes or goes to admin review. Every attempt stays in history. |
| Privacy and retention | Recruiter discovery is off until the student turns it on. Sharing is chosen per application. Account deletion removes profile, files and reports within 30 days. Audit logs are kept with personal details redacted. Copies already sent with an application are explained to the student, never presented as erased. |
| Labels (reconfirmed 20 Dec) | The master correction prompt asked for "assessment-verified". The owner kept **Assessed**. |
| Matching | Show **explained counts** ("4 of 5 required skills supported by evidence") with the evidence for each part. No weighted match score and no ranking. |
| GitHub and recruiter assessments | Brought back into this release: GitHub by **public repository URL** (no OAuth). Recruiters assemble assessments only from **admin-approved items**. |
| External jobs | HI Skill employer jobs only until a licensed API key exists. Connector architecture and admin review are built. No scraping. |
| Operational ownership | One **admin** role checks employers, creates recruiter accounts, approves assessment items and translations, and decides report disputes. Each action requires a written reason and is audit-logged. Separate reviewer permissions can follow when the team grows. |
| Kit answer count | `answers/sample_answers.csv` contains **22** scored answers (A001–A022), not 24. Use 22. |

**Coverage at approval.** The 8 roles require 28 distinct skills. The kit has items for 10 of them: Python 25, SQL 3, Git 2, spreadsheets 2, statistics 2 and networking 2, plus 1 each for HTML and CSS, APIs and JSON, software testing and Linux. The other 18 have none: JavaScript, data structures, debugging, data cleaning, data visualisation, written communication, explaining ideas, teamwork, troubleshooting, customer handling, ticketing tools, requirement gathering, process mapping, backend development, frontend development, test case design, attention to detail and problem solving. Per role: Junior Software Developer 3/7, Web Developer 3/5, Data Analyst 3/6, QA Tester 1/5, IT Support 2/5, Technical Customer Support 0/5, Business Analyst 1/5, Backend Trainee 5/6. Kit items are fictional and must be replaced by reviewed items before a live pilot.

**Still open.** Brand approval and the review of key copy with Hindi and Kannada readers. Deadlines and accommodation policy for timed assessments. Building a matched-language fairness set, since all kit probe sets use English text.

**Review boundary.** This is Part 1 of four. The release horizons above describe product scope, without redefining Parts 2–4. Those parts and all implementation remain pending approval.

The opening tokens and visual sections follow the [Google DESIGN.md format](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md). Use the screen IDs, worked example and acceptance checks alongside those tokens when reviewing Stitch designs.
