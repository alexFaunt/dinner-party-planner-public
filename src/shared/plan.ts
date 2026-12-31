import { type Plan, parseClock, type Step, schedule } from './engine.ts'

/** Everything the browser needs to draw the chart. The chat object owns it. */
export type PlanView = {
  plan: Plan | null
  guestsArrive: string | null
  /** When Done was pressed for a step, in minutes since midnight. */
  doneAt: Record<string, number>
  cookingStartedAt: number | null
}

export const EMPTY_VIEW: PlanView = { plan: null, guestsArrive: null, doneAt: {}, cookingStartedAt: null }

export const AREAS = [
  { id: 'oven', name: 'Oven', temp: '' },
  { id: 'hob', name: 'Hob', temp: '' },
  { id: 'counter', name: 'Counter', temp: '' },
  { id: 'fridge', name: 'Fridge', temp: '' },
]

export function formatClock(minutes: number): string {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60) % 24
  return `${String(hours).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

export type TimedStep = {
  step: Step
  dishName: string
  start: number
  /** When the hands-on work is planned to end. */
  workEnd: number
  /** When the cooking or waiting after it ends. Null if there is none. */
  thenEnd: number | null
}

export function timeSteps(plan: Plan): TimedStep[] {
  return schedule(plan, [], 0).steps.map((item) => ({
    step: item.step,
    dishName: item.dishName,
    start: item.start,
    workEnd: item.workEnd,
    thenEnd: item.processEnd,
  }))
}

export type CourseTime = { id: string; name: string; time: number; lateBy: number }

export function courseTimes(plan: Plan): CourseTime[] {
  const planned = new Map(plan.courses.map((course) => [course.id, parseClock(course.time)]))
  return schedule(plan, [], 0).courses.map((course) => ({
    id: course.id,
    name: course.name,
    time: course.time,
    lateBy: course.time - (planned.get(course.id) ?? course.time),
  }))
}

/** True when the step starts or ends cooking, resting or chilling. */
export function isBoundaryStep(plan: Plan, stepId: string): boolean {
  return plan.steps.some((step) => (step.id === stepId && step.then !== undefined) || step.then?.until === stepId)
}

function stepLine(item: TimedStep, doneAt: Record<string, number>): string {
  const { step } = item
  const then = step.then ? `then ${step.then.kind} ${step.then.min}m${step.then.until ? ` until ${step.then.until}` : ''}` : 'no wait'
  const waits = step.after.length > 0 ? `after ${step.after.join(',')}` : 'after nothing'
  const doneOrUndefined = doneAt[step.id]
  const status = doneOrUndefined === undefined ? 'not done' : `done ${formatClock(doneOrUndefined)}`
  return `${step.id} | ${formatClock(item.start)} | ${step.workMin}m hands-on | ${then} | ${step.area} | ${waits} | ${status} | ${step.label}`
}

/** A short text version of the plan for the model. It never sees the full plan data. */
export function summarisePlan(view: PlanView, now: number | null): string {
  const clockLine = now === null ? 'The time now is not known.' : `The time now is ${formatClock(now)}.`
  const cookingLine =
    view.cookingStartedAt === null ? 'Cooking has not started.' : `Cooking started at ${formatClock(view.cookingStartedAt)}.`
  if (!view.plan) return `${clockLine} ${cookingLine}\nThere is no plan yet.`
  const courses = courseTimes(view.plan)
    .map(
      (course) => `${course.id} ${formatClock(course.time)} (${course.name})${course.lateBy > 0 ? ` running ${course.lateBy}m late` : ''}`,
    )
    .join('; ')
  const lines = timeSteps(view.plan).map((item) => stepLine(item, view.doneAt))
  return [
    `${clockLine} ${cookingLine}`,
    `Guests arrive ${view.guestsArrive ?? 'unknown'}. Courses: ${courses}.`,
    'Steps (id | starts | hands-on | then | area | waits for | status | title):',
    ...lines,
  ].join('\n')
}
