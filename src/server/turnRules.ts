export const TOOL_NAMES = ['set_meal', 'add_steps', 'update_step', 'move_step', 'remove_steps', 'set_course_time', 'start_cooking'] as const
export type ToolName = (typeof TOOL_NAMES)[number]

/** True when the cook's message says they are starting to cook. */
export function wantsToStart(text: string): boolean {
  return /\b(start|starting|begin|beginning) (to cook|cooking|now)\b|\bcooking now\b|\blet'?s (start|begin|get started)\b/i.test(text)
}

/** Reads the clock time from a button press message such as "[Rub chicken](step rub) done at 11:32". */
export function pressTime(text: string): number | null {
  const found = /^\[.*\]\(step .*\) (?:done|needs more time) at (\d\d):(\d\d)$/s.exec(text)
  return found ? Number(found[1]) * 60 + Number(found[2]) : null
}

export type RoundFacts = {
  /** Which round of this turn is about to run. The first is 0. */
  round: number
  maxRounds: number
  askedToStart: boolean
  /** True when the turn came from a Done or Need more time button. */
  fromButton: boolean
  /** Tools that already saved something in this turn. */
  saved: string[]
}

/** Picks the tools the model may use in the next round. An empty list makes it reply in words. */
export function toolsForRound(facts: RoundFacts): ToolName[] {
  if (facts.round >= facts.maxRounds - 1 || facts.saved.includes('start_cooking')) return []
  return TOOL_NAMES.filter((name) => {
    if (name === 'start_cooking') return facts.askedToStart && !facts.fromButton
    if (name === 'add_steps') return !facts.fromButton
    if (name === 'set_meal') return !facts.fromButton && !facts.saved.includes(name)
    return true
  })
}

const NUMBER_FIELDS = new Set(['workMin', 'min', 'thenMin', 'minutesBeforeCourse', 'minutesLater'])

function unwrap(value: unknown, key = ''): unknown {
  if (typeof value === 'string' && NUMBER_FIELDS.has(key) && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value)
  if (typeof value === 'string' && /^\s*[[{]/.test(value)) {
    try {
      return unwrap(JSON.parse(value))
    } catch {
      return value
    }
  }
  if (Array.isArray(value)) return value.map((inner) => unwrap(inner))
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([innerKey, inner]) => [innerKey, unwrap(inner, innerKey)]))
  }
  return value
}

/** Llama often sends a list or a number as text, e.g. "[1, 2]" or "110". This turns them back. */
export function repairToolInput(input: string): string | null {
  try {
    const repaired = JSON.stringify(unwrap(JSON.parse(input)))
    return repaired === JSON.stringify(JSON.parse(input)) ? null : repaired
  } catch {
    return null
  }
}

/** Added to the system prompt in the last round, when the model has no tools left. */
export const LAST_ROUND_NOTE =
  'The tools are now closed for this turn. Reply to the cook in one or two plain sentences. Do not write JSON or tool calls.'
