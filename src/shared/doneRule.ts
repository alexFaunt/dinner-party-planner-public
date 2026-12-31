export type Press = {
  kind: 'done' | 'more-time'
  /** When the hands-on work was planned to end, in minutes since midnight. */
  plannedEnd: number
  /** When the button was pressed. */
  at: number
  /** True when the step starts or ends cooking, resting or chilling. */
  isBoundary: boolean
}

export const SLACK_MIN = 5

/** Decides if the model should look at a button press. When unsure, the answer is yes. */
export function needsModel(press: Press): boolean {
  if (press.kind === 'more-time') return true
  const lateBy = press.at - press.plannedEnd
  if (!Number.isFinite(lateBy)) return true
  if (lateBy > SLACK_MIN) return true
  return press.isBoundary && Math.abs(lateBy) > SLACK_MIN
}
