// NOTICE: this file was taken from another experiment. It contains bugs and bloat.
// Only planSchema, schedule and parseClock are used here.
import { z } from 'zod'

const courseId = z.enum(['starter', 'main', 'pudding'])

const thenBase = { label: z.string(), doing: z.string(), area: z.string(), min: z.number() }

// Cooking has a target time only. Extra keys such as minMin are rejected.
const cookSchema = z.strictObject({ ...thenBase, kind: z.literal('cook'), until: z.string() })

const waitSchema = z.strictObject({
  ...thenBase,
  kind: z.literal('wait'),
  until: z.string().optional(),
  minMin: z.number().optional(),
})

const thenSchema = z.discriminatedUnion('kind', [cookSchema, waitSchema])

const stepSchema = z.object({
  id: z.string(),
  dish: z.string(),
  anchor: z.enum(['delivery', 'starter', 'main', 'pudding']),
  offsetMin: z.number(),
  workMin: z.number(),
  label: z.string(),
  /** A lone ingredient belongs in the sentence, so a list needs two or more. */
  ingredients: z
    .array(z.object({ amount: z.string().min(1), item: z.string(), note: z.string().optional() }))
    .refine((list) => list.length !== 1, { message: 'List two or more ingredients, or put the one ingredient in the action text' }),
  actions: z.array(z.string()).min(1),
  /** Plain sentences shown above and below the ingredients and actions. */
  intro: z.string().optional(),
  outro: z.string().optional(),
  area: z.string(),
  after: z.array(z.string()),
  kind: z.enum(['prep', 'service']),
  flex: z.enum(['early', 'late']),
  then: thenSchema.optional(),
  doneTest: z.string().optional(),
  /** Set when someone other than the cook does this step. */
  helper: z.string().optional(),
})

type StepShape = z.infer<typeof stepSchema>

/** Lists cooking steps whose "take it out" step does not wait for them. */
function unlinkedCooks(steps: StepShape[]): string[] {
  return steps
    .filter((step) => step.then?.kind === 'cook')
    .filter((step) => !steps.some((other) => other.id === step.then?.until && other.after.includes(step.id)))
    .map((step) => step.id)
}

export const planSchema = z
  .object({
    meta: z.object({ deliveryTime: z.string() }),
    courses: z.array(z.object({ id: courseId, name: z.string(), time: z.string(), serveStep: z.string() })),
    areas: z.array(z.object({ id: z.string(), name: z.string(), temp: z.string() })),
    dishes: z.array(z.object({ id: z.string(), name: z.string() })),
    steps: z.array(stepSchema),
  })
  .refine((plan) => unlinkedCooks(plan.steps).length === 0, {
    message: 'Every cooking step must name the step that ends it, and that step must list it in "after"',
  })

export const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), stepId: z.string(), at: z.number() }),
  z.object({ type: z.literal('delay'), stepId: z.string(), until: z.number(), at: z.number() }),
  z.object({ type: z.literal('course'), course: courseId, time: z.number(), at: z.number() }),
  z.object({ type: z.literal('skip'), stepIds: z.array(z.string()), at: z.number() }),
  z.object({ type: z.literal('wait'), stepId: z.string(), min: z.number(), at: z.number() }),
  z.object({ type: z.literal('finish'), stepId: z.string(), at: z.number() }),
  z.object({ type: z.literal('move'), stepId: z.string(), area: z.string(), at: z.number() }),
])

export type Plan = z.infer<typeof planSchema>
export type Step = z.infer<typeof stepSchema>
export type CourseId = z.infer<typeof courseId>
export type PlanEvent = z.infer<typeof eventSchema>

export type StepStatus = 'done' | 'current' | 'upcoming' | 'skipped'

export type ScheduledStep = {
  step: Step
  dishName: string
  /** Planned start in minutes since midnight. Once done, the time Done was pressed. */
  start: number
  /** When Done was pressed, which is when the hands-on work ended. */
  startedAt: number | null
  /** When the hands-on work ends: planned, or actual once done. */
  workEnd: number
  /** Set when the cook ended the wait by hand. */
  processEndedAt: number | null
  /** When the hands-off part (roasting, resting) ends. Null if there is none. */
  processEnd: number | null
  status: StepStatus
}

export type CourseState = {
  id: CourseId
  name: string
  time: number
  late: boolean
  served: boolean
}

export type Schedule = {
  steps: ScheduledStep[]
  courses: CourseState[]
  currentId: string | null
}

export type BarState = 'done' | 'run' | 'late' | 'todo'

export type BarPart = 'work' | 'then'

export type Bar = {
  key: string
  stepId: string
  part: BarPart
  area: string
  dish: string
  label: string
  from: number
  to: number
  state: BarState
}

export function parseClock(text: string): number {
  const [hours, minutes] = text.split(':').map(Number)
  return (hours ?? 0) * 60 + (minutes ?? 0)
}

type Overrides = {
  started: Map<string, number>
  notBefore: Map<string, number>
  skipped: Set<string>
  courseTimes: Map<CourseId, number>
  /** Steps whose wait length was set by hand. */
  fixedWaits: Set<string>
  endedWaits: Map<string, number>
  steps: Step[]
}

function applyEvents(plan: Plan, events: PlanEvent[]): Overrides {
  const started = new Map<string, number>()
  const notBefore = new Map<string, number>()
  const skipped = new Set<string>()
  const waits = new Map<string, number>()
  const areas = new Map<string, string>()
  const endedWaits = new Map<string, number>()
  const courseTimes = new Map<CourseId, number>(plan.courses.map((course) => [course.id, parseClock(course.time)]))
  for (const event of events) {
    if (event.type === 'start') started.set(event.stepId, event.at)
    if (event.type === 'delay') notBefore.set(event.stepId, event.until)
    if (event.type === 'skip') for (const id of event.stepIds) skipped.add(id)
    if (event.type === 'wait') waits.set(event.stepId, event.min)
    if (event.type === 'move') areas.set(event.stepId, event.area)
    if (event.type === 'finish') endedWaits.set(event.stepId, event.at)
    if (event.type === 'course') courseTimes.set(event.course, event.time)
  }
  for (const [stepId, endedAt] of endedWaits) {
    const startedAtOrUndefined = started.get(stepId)
    if (startedAtOrUndefined !== undefined) waits.set(stepId, Math.max(0, endedAt - startedAtOrUndefined))
  }
  const steps = plan.steps.map((step) => {
    const waitOrUndefined = waits.get(step.id)
    const then = step.then && waitOrUndefined !== undefined ? { ...step.then, min: waitOrUndefined } : step.then
    const area = areas.get(step.id) ?? step.area
    const movedThen = then && then.area === step.area ? { ...then, area } : then
    return { ...step, area, then: movedThen }
  })
  return { started, notBefore, skipped, courseTimes, fixedWaits: new Set(waits.keys()), endedWaits, steps }
}

/** Orders steps so every step comes after the steps it waits for. */
function dependencyOrder(steps: Step[]): Step[] {
  const byId = new Map(steps.map((step) => [step.id, step]))
  const ordered: Step[] = []
  const seen = new Set<string>()
  const visit = (step: Step) => {
    if (seen.has(step.id)) return
    seen.add(step.id)
    for (const id of step.after) {
      const dependency = byId.get(id)
      if (dependency) visit(dependency)
    }
    ordered.push(step)
  }
  steps.forEach(visit)
  return ordered
}

/** True when the time between the two steps is fixed: cooking, or a wait set by hand. */
function isFixedGap(before: Step, after: Step, fixedWaits: Set<string>): boolean {
  if (before.then?.until !== after.id) return false
  return before.then.kind === 'cook' || fixedWaits.has(before.id)
}

/** Shortest wait between one step's hands-on work ending and the next step starting. */
function shortestWait(before: Step, after: Step, fixedWaits: Set<string>): number {
  const then = before.then
  if (!then || then.until !== after.id) return 0
  if (then.kind === 'cook' || fixedWaits.has(before.id)) return then.min
  return then.minMin ?? then.min
}

type StartInput = {
  ordered: Step[]
  overrides: Overrides
  deliveryTime: number
  now: number
  courseShift: Map<CourseId, number>
}

function plannedBase(step: Step, input: StartInput): number {
  if (step.anchor === 'delivery') return input.deliveryTime + step.offsetMin
  const courseTime = input.overrides.courseTimes.get(step.anchor) ?? 0
  const shift = step.flex === 'late' ? (input.courseShift.get(step.anchor) ?? 0) : 0
  return courseTime + step.offsetMin + shift
}

function computeStarts(input: StartInput): Map<string, number> {
  const { ordered, overrides, now } = input
  const byId = new Map(ordered.map((step) => [step.id, step]))
  const starts = new Map<string, number>()
  for (const step of ordered) {
    const startedAt = overrides.started.get(step.id)
    if (startedAt !== undefined) {
      starts.set(step.id, startedAt)
      continue
    }
    // Cooking time is fixed, so the step that ends it follows the cooking, not the course.
    const endsFixedGap = step.after.some((id) => {
      const dependency = byId.get(id)
      return dependency !== undefined && !overrides.skipped.has(id) && isFixedGap(dependency, step, overrides.fixedWaits)
    })
    const base = endsFixedGap ? -Infinity : plannedBase(step, input)
    let start = Math.max(base, overrides.notBefore.get(step.id) ?? -Infinity)
    for (const id of step.after) {
      const dependency = byId.get(id)
      if (!dependency || overrides.skipped.has(id)) continue
      // Done means the hands-on work is finished. Until then, expect it to finish on plan or now.
      const workEnd = overrides.started.get(id) ?? Math.max((starts.get(id) ?? 0) + dependency.workMin, now)
      start = Math.max(start, workEnd + shortestWait(dependency, step, overrides.fixedWaits))
    }
    starts.set(step.id, start)
  }
  return starts
}

/** How many minutes each course will be late if nothing else changes. */
function courseSlips(plan: Plan, input: StartInput): Map<CourseId, number> {
  const starts = computeStarts(input)
  const slips = new Map<CourseId, number>()
  for (const course of plan.courses) {
    const serve = input.ordered.find((step) => step.id === course.serveStep)
    if (!serve || input.overrides.started.has(serve.id)) continue
    const lateBy = (starts.get(serve.id) ?? 0) - plannedBase(serve, input)
    slips.set(course.id, Math.max(0, Math.ceil(lateBy - 0.01)))
  }
  return slips
}

export function schedule(plan: Plan, events: PlanEvent[], now: number): Schedule {
  const overrides = applyEvents(plan, events)
  const ordered = dependencyOrder(overrides.steps)
  const base: StartInput = {
    ordered,
    overrides,
    now,
    deliveryTime: parseClock(plan.meta.deliveryTime),
    courseShift: new Map(),
  }
  const slips = courseSlips(plan, base)
  const starts = computeStarts({ ...base, courseShift: slips })
  const dishNames = new Map(plan.dishes.map((dish) => [dish.id, dish.name]))

  const workEndOf = (step: Step) => overrides.started.get(step.id) ?? (starts.get(step.id) ?? 0) + step.workMin
  const processEnd = (step: Step): number | null => {
    if (!step.then) return null
    const endedAtOrUndefined = overrides.endedWaits.get(step.id)
    if (endedAtOrUndefined !== undefined) return endedAtOrUndefined
    const untilId = step.then.until
    if (untilId && !overrides.skipped.has(untilId) && starts.has(untilId)) return starts.get(untilId) ?? null
    return workEndOf(step) + step.then.min
  }

  const sorted = overrides.steps
    .map((step, index) => ({ step, index, start: starts.get(step.id) ?? 0 }))
    .sort((a, b) => a.start - b.start || a.index - b.index)
  const currentOrUndefined = sorted.find(({ step }) => !overrides.started.has(step.id) && !overrides.skipped.has(step.id))
  const currentId = currentOrUndefined?.step.id ?? null

  const steps = sorted.map(({ step, start }): ScheduledStep => {
    const startedAt = overrides.started.get(step.id) ?? null
    let status: StepStatus = 'upcoming'
    if (overrides.skipped.has(step.id)) status = 'skipped'
    else if (startedAt !== null) status = 'done'
    else if (step.id === currentId) status = 'current'
    return {
      step,
      dishName: dishNames.get(step.dish) ?? step.dish,
      start,
      startedAt,
      workEnd: workEndOf(step),
      processEndedAt: overrides.endedWaits.get(step.id) ?? null,
      processEnd: processEnd(step),
      status,
    }
  })

  const courses = plan.courses.map((course): CourseState => {
    const slip = slips.get(course.id) ?? 0
    return {
      id: course.id,
      name: course.name,
      time: (overrides.courseTimes.get(course.id) ?? 0) + slip,
      late: slip > 0,
      served: overrides.started.has(course.serveStep),
    }
  })
  return { steps, courses, currentId }
}

/** True while a started step's hands-off part is still going. */
export function isProcessRunning(item: ScheduledStep, all: ScheduledStep[], now: number): boolean {
  if (item.startedAt === null || item.processEnd === null || !item.step.then) return false
  if (item.processEndedAt !== null) return false
  const untilId = item.step.then.until
  const untilOrUndefined = untilId ? all.find((other) => other.step.id === untilId) : undefined
  if (untilOrUndefined && untilOrUndefined.status !== 'skipped') return untilOrUndefined.startedAt === null
  return now < item.processEnd
}

const SHORTEST_WORK_BAR_MIN = 5

export function buildBars(result: Schedule, now: number): Bar[] {
  const bars: Bar[] = []
  for (const item of result.steps) {
    if (item.status === 'skipped') continue
    const { step, workEnd } = item
    const started = item.startedAt !== null
    if (step.workMin >= SHORTEST_WORK_BAR_MIN) {
      const state: BarState = !started ? 'todo' : now < workEnd ? 'run' : 'done'
      bars.push({
        key: `${step.id}-work`,
        stepId: step.id,
        part: 'work',
        area: step.area,
        dish: step.dish,
        label: step.label,
        from: workEnd - step.workMin,
        to: workEnd,
        state,
      })
    }
    if (step.then && item.processEnd !== null) {
      const running = isProcessRunning(item, result.steps, now)
      let state: BarState = 'todo'
      if (started) state = !running ? 'done' : now > item.processEnd ? 'late' : 'run'
      const to = Math.max(item.processEnd, workEnd + 1)
      bars.push({
        key: `${step.id}-then`,
        stepId: step.id,
        part: 'then',
        area: step.then.area,
        dish: step.dish,
        label: step.then.label,
        from: workEnd,
        to,
        state,
      })
    }
  }
  return bars
}

/** The event for "this step is not ready yet, give it more minutes". */
export function delayStepEvent(item: ScheduledStep, minutes: number, now: number): PlanEvent {
  return { type: 'delay', stepId: item.step.id, until: Math.max(item.start, now) + minutes, at: now }
}

/** The event for "this timer needs more minutes". */
export function extendTimerEvent(item: ScheduledStep, all: ScheduledStep[], minutes: number, now: number): PlanEvent {
  const untilId = item.step.then?.until
  const untilOrUndefined = untilId ? all.find((other) => other.step.id === untilId) : undefined
  if (untilOrUndefined) return delayStepEvent(untilOrUndefined, minutes, now)
  const end = Math.max(item.processEnd ?? now, now) + minutes
  return { type: 'wait', stepId: item.step.id, min: end - item.workEnd, at: now }
}

export type Notice = {
  lines: string[]
  alternative: { course: CourseId; time: number; courseName: string } | null
}

const waitLength = (item: ScheduledStep) => (item.processEnd ?? 0) - item.workEnd

/** Says in plain words what a change did to the plan. Null when nothing got worse. */
export function describeChange(before: Schedule, after: Schedule): Notice | null {
  const lines: string[] = []
  const cutByCourse = new Map<string, number>()
  for (const item of after.steps) {
    const previous = before.steps.find((other) => other.step.id === item.step.id)
    if (!previous || !item.step.then?.until || item.status === 'skipped' || item.processEndedAt !== null) continue
    // A wait the cook has already ended is their choice, not a cut.
    const untilId = item.step.then.until
    if (after.steps.some((other) => other.step.id === untilId && other.startedAt !== null)) continue
    const cut = Math.round(waitLength(previous) - waitLength(item))
    const alreadyRunning = previous.startedAt !== null && item.processEndedAt === null
    if (cut <= -1 && alreadyRunning) lines.push(longerLine(item, -cut))
    if (cut < 1) continue
    lines.push(`${item.step.then.label} is cut from ${Math.round(waitLength(previous))} to ${Math.round(waitLength(item))} minutes.`)
    cutByCourse.set(item.step.anchor, Math.max(cut, cutByCourse.get(item.step.anchor) ?? 0))
  }
  let alternative: Notice['alternative'] = null
  for (const course of after.courses) {
    const previous = before.courses.find((other) => other.id === course.id)
    const moved = previous !== undefined && !course.served && Math.round(previous.time) !== Math.round(course.time)
    if (moved) lines.push(`${course.name} moves from ${formatClock(previous.time)} to ${formatClock(course.time)}.`)
    const cut = cutByCourse.get(course.id) ?? 0
    if (!moved && cut > 0 && alternative === null) alternative = { course: course.id, time: course.time + cut, courseName: course.name }
  }
  return lines.length > 0 ? { lines, alternative } : null
}

function longerLine(item: ScheduledStep, extraMin: number): string {
  const label = item.step.then?.label ?? item.step.label
  return `${label} now runs ${extraMin} minutes longer, until ${formatClock(item.processEnd ?? 0)}.`
}

function formatClock(minute: number): string {
  const whole = Math.round(minute)
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}
