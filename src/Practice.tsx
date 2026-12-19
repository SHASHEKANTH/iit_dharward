import { useState } from "react"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Action, Area, Intro, Note } from "./shared"
import { blankAttempt, reportFor, reports, type Attempt } from "./data"
import { useDemo } from "./demo"

type Question = { en: string; hi: string; kn: string }
type Exercise = {
  question: Question
  choices: string[]
  answer: string
  task: Question
  solution: string
  viva: Question
}
const practice: Record<string, Exercise> = {
  python: {
    question: {
      en: "Which Python module reads CSV fields with quoted commas?",
      hi: "कौन सा Python मॉड्यूल उद्धरण चिह्नों के अंदर अल्पविराम वाले CSV फ़ील्ड पढ़ता है?",
      kn: "ಉದ್ಧರಣ ಚಿಹ್ನೆಗಳ ಒಳಗೆ ಅಲ್ಪವಿರಾಮ ಇರುವ CSV ಭಾಗಗಳನ್ನು ಓದಲು ಯಾವ Python ಮಾಡ್ಯೂಲ್ ಬಳಸಬಹುದು?",
    },
    choices: ["json", "csv", "math"],
    answer: "csv",
    task: {
      en: "Write the Python expression that is True when the string title is empty after stripping whitespace. Use not and strip().",
      hi: "ऐसा Python व्यंजक लिखें जो खाली जगह हटाने पर title खाली हो तो True दे। not और strip() का उपयोग करें।",
      kn: "ಖಾಲಿ ಜಾಗ ತೆಗೆದ ನಂತರ title ಖಾಲಿಯಾಗಿದ್ದರೆ True ನೀಡುವ Python ಅಭಿವ್ಯಕ್ತಿ ಬರೆಯಿರಿ. not ಮತ್ತು strip() ಬಳಸಿ.",
    },
    solution: "not title.strip()",
    viva: {
      en: "In Library loans, why would splitting a line on every comma corrupt a title? Explain your fix and one test.",
      hi: "Library loans में हर अल्पविराम पर पंक्ति तोड़ने से शीर्षक कैसे बिगड़ सकता है? अपना समाधान और एक परीक्षण बताइए।",
      kn: "Library loans ನಲ್ಲಿ ಪ್ರತಿ ಅಲ್ಪವಿರಾಮದಲ್ಲೂ ಸಾಲನ್ನು ವಿಭಜಿಸಿದರೆ ಶೀರ್ಷಿಕೆ ಏಕೆ ತಪ್ಪಾಗಬಹುದು? ನಿಮ್ಮ ಪರಿಹಾರ ಮತ್ತು ಒಂದು ಪರೀಕ್ಷೆಯನ್ನು ವಿವರಿಸಿ.",
    },
  },
  sql: {
    question: {
      en: "Which clause filters rows before grouping?",
      hi: "समूह बनाने से पहले कौन सा खंड पंक्तियाँ छाँटता है?",
      kn: "ಗುಂಪು ಮಾಡುವ ಮೊದಲು ಯಾವ ಪದ ಸಾಲುಗಳನ್ನು ಶೋಧಿಸುತ್ತದೆ?",
    },
    choices: ["ORDER BY", "WHERE", "HAVING"],
    answer: "WHERE",
    task: {
      en: "Select the title column from loans where overdue = 1. Use a single SELECT statement.",
      hi: "loans में जहाँ overdue = 1 है वहाँ से title चुनने के लिए एक SELECT कथन लिखें।",
      kn: "loans ಪಟ್ಟಿಯಲ್ಲಿ overdue = 1 ಇರುವ title ಪಡೆಯಲು ಒಂದು SELECT ಹೇಳಿಕೆ ಬರೆಯಿರಿ.",
    },
    solution: "SELECT title FROM loans WHERE overdue = 1",
    viva: {
      en: "How would you check that returned books stay out of the overdue list?",
      hi: "आप कैसे जाँचेंगे कि लौटाई गई किताबें बकाया सूची में न आएँ?",
      kn: "ಮರಳಿಸಿದ ಪುಸ್ತಕಗಳು ಬಾಕಿ ಪಟ್ಟಿಯಲ್ಲಿ ಇಲ್ಲವೆಂದು ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತೀರಿ?",
    },
  },
  git: {
    question: {
      en: "Which command records staged changes?",
      hi: "स्टेज किए बदलाव कौन सा कमांड दर्ज करता है?",
      kn: "ಸಿದ್ಧಪಡಿಸಿದ ಬದಲಾವಣೆಗಳನ್ನು ದಾಖಲಿಸುವ ಆದೇಶ ಯಾವುದು?",
    },
    choices: ["git status", "git add", "git commit"],
    answer: "git commit",
    task: {
      en: "Create and switch to a new branch named fix-title with git switch and its short option.",
      hi: "git switch के छोटे विकल्प का उपयोग करके fix-title नाम की नई ब्रांच बनाएँ और उस पर जाएँ।",
      kn: "git switch ನ ಚಿಕ್ಕ ಆಯ್ಕೆ ಬಳಸಿ fix-title ಎಂಬ ಹೊಸ ಶಾಖೆ ರಚಿಸಿ ಅದಕ್ಕೆ ಬದಲಿಸಿ.",
    },
    solution: "git switch -c fix-title",
    viva: {
      en: "How would a separate branch help the library team review your fix?",
      hi: "अलग ब्रांच से आपकी टीम को बदलाव की समीक्षा में कैसे मदद मिलेगी?",
      kn: "ಪ್ರತ್ಯೇಕ ಶಾಖೆಯು ನಿಮ್ಮ ಬದಲಾವಣೆ ಪರಿಶೀಲಿಸಲು ತಂಡಕ್ಕೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ?",
    },
  },
}
const labels = ["Knowledge", "Practical", "Project viva"]
function matches(id: string, raw: string) {
  const normalise = (s: string) =>
    id === "sql"
      ? s
          .trim()
          .toLowerCase()
          .replace(/;$/, "")
          .replace(/\s*=\s*/g, "=")
          .replace(/\s+/g, " ")
      : s.trim().replace(/\s+/g, " ")
  return normalise(raw) === normalise(practice[id].solution)
}
export function Practice({ id }: { id: string }) {
  const { state, update } = useDemo()
  const [check, setCheck] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const exercise = practice[id]
  const current = state.attempts[id] || blankAttempt
  const save = (patch: Partial<Attempt>) =>
    update({ attempts: { ...state.attempts, [id]: { ...current, ...patch } } })
  const lang = state.language
  if (!exercise)
    return (
      <div className="flow">
        <Intro title="Assessments">
          Try a knowledge question, a practical task and a text-based project viva. Select the question
          language in the header.
        </Intro>
        <div className="records">
          {reports.map((r) => (
            <div key={r.id} className="record spread">
              <div>
                <h3>{r.title}</h3>
                <p>{r.next}</p>
              </div>
              <Action outline to={"student/assessments/" + r.id}>
                {state.attempts[r.id]?.complete
                  ? "View results"
                  : state.attempts[r.id]
                    ? "Continue"
                    : "Start practice"}
              </Action>
            </div>
          ))}
        </div>
        <Note title="Practice stays separate">
          These untimed examples use a local answer key. They do not change your skill report.
        </Note>
      </div>
    )
  const title = reportFor(id).title
  if (current.complete)
    return (
      <div className="flow form-width">
        <Intro title={title + " practice results"}>Library loans · Practice only</Intro>
        <Note title="Practice saved" success>
          Your example report and recruiter summary are unchanged.
        </Note>
        <dl className="measures">
          {["Knowledge", "Practical", "Viva"].map((k, i) => (
            <div key={k} className="spread">
              <dt>{k}</dt>
              <dd>
                {
                  [
                    current.knowledge === exercise.answer ? "1 / 1" : "0 / 1",
                    matches(id, current.practical) ? "Matches example" : "Review answer",
                    "Unscored",
                  ][i]
                }
              </dd>
            </div>
          ))}
        </dl>
        <p>
          Knowledge answer · <strong>{exercise.answer}</strong>
        </p>
        <p>One practical solution</p>
        <pre>{exercise.solution}</pre>
        <p>Your viva response</p>
        <p className="bracket">{current.viva}</p>
        <div className="actions">
          <Action to={"student/reports/" + id}>Return to report</Action>
          <Button
            variant="outline"
            onClick={() => {
              if (window.confirm("Replace your practice responses with a new attempt?")) {
                save(blankAttempt)
                setCheck(false)
                setConfirm(false)
              }
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    )
  const step = current.step
  return (
    <section className="flow form-width">
      <Intro title={title + " practice"}>
        Library loans · {step + 1} of 3 · {labels[step]}
      </Intro>
      {confirm ? (
        <>
          <h2>Review your answers</h2>
          <ol className="records">
            {[current.knowledge, current.practical, current.viva].map((a, i) => (
              <li className="record" key={i}>
                <h3>{labels[i]}</h3>
                <p>{a}</p>
              </li>
            ))}
          </ol>
          <p>The demo checks two answers against examples. Your viva is saved without an AI score.</p>
          <div className="actions">
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Edit answers
            </Button>
            <Button onClick={() => save({ complete: true })}>Submit practice</Button>
          </div>
        </>
      ) : (
        <>
          <FieldGroup>
            {step === 0 ? (
              <FieldSet>
                <FieldLegend>
                  <span lang={lang}>{exercise.question[lang]}</span>
                </FieldLegend>
                <RadioGroup value={current.knowledge} onValueChange={(v) => save({ knowledge: v })}>
                  {exercise.choices.map((v, i) => (
                    <Field key={v} orientation="horizontal">
                      <RadioGroupItem id={"choice-" + i} value={v} />
                      <FieldLabel htmlFor={"choice-" + i}>{v}</FieldLabel>
                    </Field>
                  ))}
                </RadioGroup>
              </FieldSet>
            ) : step === 1 ? (
              <>
                <p lang={lang}>{exercise.task[lang]}</p>
                <Area
                  label="Your solution"
                  value={current.practical}
                  maxLength={800}
                  spellCheck={false}
                  onChange={(e) => {
                    save({ practical: e.target.value })
                    setCheck(false)
                  }}
                />
                <p className="small subtle">
                  This compares text with a sample answer. No code runs here.
                </p>
                <div>
                  <Button
                    variant="outline"
                    disabled={!current.practical.trim()}
                    onClick={() => setCheck(true)}
                  >
                    Check answer
                  </Button>
                </div>
                {check && (
                  <Note
                    title={
                      matches(id, current.practical)
                        ? "Matches the example"
                        : "Your answer differs from the example"
                    }
                  >
                    {matches(id, current.practical)
                      ? "Continue to the viva."
                      : "There may be other valid solutions. Check spelling and the requested format."}
                  </Note>
                )}
              </>
            ) : (
              <>
                <p lang={lang}>{exercise.viva[lang]}</p>
                <Area
                  label="Your explanation"
                  maxLength={1800}
                  value={current.viva}
                  onChange={(e) => save({ viva: e.target.value })}
                />
              </>
            )}
          </FieldGroup>
          <div className="actions">
            {step > 0 && (
              <Button variant="outline" onClick={() => save({ step: step - 1 })}>
                Back
              </Button>
            )}
            <Button
              disabled={![current.knowledge, current.practical, current.viva][step].trim()}
              onClick={() => (step === 2 ? setConfirm(true) : save({ step: step + 1 }))}
            >
              {step === 2 ? "Review answers" : "Continue"}
            </Button>
          </div>
          <p className="small subtle">
            Untimed · Answers stay in this tab. Changing language keeps them intact.
          </p>
        </>
      )}
    </section>
  )
}
