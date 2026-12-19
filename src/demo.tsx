import { createContext, useContext, useState, type ReactNode } from "react"
import { initial, type DemoState, dateNow } from "./data"

const key = "hi-skill.prototype.v1"
type Update = (changes: Partial<DemoState>, event?: string) => void
const Demo = createContext<{ state: DemoState; update: Update; reset: () => void } | null>(null)
function readState(): DemoState {
  try {
    const raw = sessionStorage.getItem(key)
    return raw ? { ...initial, ...JSON.parse(raw) } : initial
  } catch {
    return initial
  }
}
export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(readState)
  const [limited, setLimited] = useState(false)
  function save(next: DemoState) {
    setState(next)
    try {
      sessionStorage.setItem(key, JSON.stringify(next))
      setLimited(false)
    } catch {
      setLimited(true)
    }
  }
  function update(changes: Partial<DemoState>, event?: string) {
    const next = { ...state, ...changes }
    if (event) next.activity = [dateNow() + " · " + event, ...state.activity].slice(0, 60)
    save(next)
  }
  return (
    <Demo.Provider value={{ state, update, reset: () => save(initial) }}>
      {limited && (
        <p role="alert" className="storage-warning">
          Session storage is unavailable. Changes will be lost on refresh.
        </p>
      )}
      {children}
    </Demo.Provider>
  )
}
export function useDemo() {
  const value = useContext(Demo)
  if (!value) throw new Error("Missing demo provider")
  return value
}
