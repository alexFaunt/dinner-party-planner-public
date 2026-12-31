import { type Plan, parseClock, planSchema, type Step } from '../shared/engine'
import { AREAS, courseTimes, formatClock, type PlanView, timeSteps } from '../shared/plan'
import type {
  AddStepsInput,
  MoveStepInput,
  RemoveStepsInput,
  SetCourseTimeInput,
  SetMealInput,
  StepInput,
  UpdateStepInput,
} from './toolSchemas'

/** What a tool call gives back to the model. A plan that fails the checks is not saved. */
/** `problems` are for the model to fix. `busyTimes` lists times two jobs clash, for the cook to know. */
export type EditResult = { ok: boolean; view: PlanView; message: string; problems: string[]; busyTimes: string[] }

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function serveStepId(course: string): string {
  return `serve-${course}`
}

function serveStep(course: Step['anchor'], name: string): Step {
  return {
    id: serveStepId(course),
    dish: slug(name),
    anchor: course,
    offsetMin: 0,
    workMin: 5,
    label: `Serve the ${name.toLowerCase()}`,
    ingredients: [],
    actions: ['Plate up and take it to the table.'],
    area: 'counter',
    after: [],
    kind: 'service',
    flex: 'late',
  }
}

function toThen(input: StepInput): Step['then'] {
  const then = input.then
  if (!then) return undefined
  const label = then.label ?? input.label
  const shared = { label, doing: label, area: then.area ?? input.area, min: then.min }
  // A cook that ends at serving is kept as a wait, or the engine would serve when the cooking ends, not at the course time.
  if (then.kind === 'cook' && then.until && !then.until.startsWith('serve-')) return { ...shared, kind: 'cook', until: then.until }
  return then.until ? { ...shared, kind: 'wait', until: then.until } : { ...shared, kind: 'wait' }
}

function toStep(input: StepInput): Step {
  return {
    id: input.id,
    dish: slug(input.dish),
    anchor: input.course,
    offsetMin: -input.minutesBeforeCourse,
    workMin: input.workMin,
    label: input.label,
    ingredients: [],
    actions: input.actions && input.actions.length > 0 ? input.actions : [input.label],
    area: input.area,
    after: input.after ?? [],
    kind: 'prep',
    // "early" keeps a step where it is when its course runs late. Only serving moves.
    flex: 'early',
    then: toThen(input),
  }
}

/** Makes the step that ends a cook or a wait list it in "after", so it cannot start too soon. */
function linkEndings(steps: Step[]): Step[] {
  return steps.map((step) => {
    const enders = steps.filter((other) => other.then?.until === step.id && !step.after.includes(other.id)).map((other) => other.id)
    return enders.length > 0 ? { ...step, after: [...step.after, ...enders] } : step
  })
}

/** Drops links to steps that do not exist, and says so. The rest of the plan is still saved. */
function dropUnknownLinks(steps: Step[]): { steps: Step[]; notes: string[] } {
  const ids = new Set(steps.map((step) => step.id))
  const notes: string[] = []
  const cleaned = steps.map((step) => {
    const unknownAfter = step.after.filter((id) => !ids.has(id))
    for (const id of unknownAfter) notes.push(`Step "${step.id}" waits for "${id}", but no step has that id. That link was ignored.`)
    const untilOrUndefined = step.then?.until
    const unknownUntil = untilOrUndefined !== undefined && !ids.has(untilOrUndefined)
    if (unknownUntil)
      notes.push(`Step "${step.id}" runs until "${untilOrUndefined}", but no step has that id. It now runs for its minutes only.`)
    const then = step.then && unknownUntil ? { ...step.then, kind: 'wait' as const, until: undefined } : step.then
    return { ...step, after: step.after.filter((id) => ids.has(id)), then }
  })
  return { steps: cleaned, notes }
}

function unknownCourses(steps: Step[], courses: Plan['courses']): string[] {
  const courseIds = new Set<string>(courses.map((course) => course.id))
  return steps
    .filter((step) => !courseIds.has(step.anchor))
    .map((step) => `Step "${step.id}" is for the ${step.anchor} course, but set_meal did not include it.`)
}

function dishesOf(steps: Step[], names: Map<string, string>): Plan['dishes'] {
  const ids = [...new Set(steps.map((step) => step.dish))]
  return ids.map((id) => ({ id, name: names.get(id) ?? id }))
}

const MAX_BUSY_TIMES = 3

/** Pairs of hands-on steps that need the cook at the same time. Only the first few are listed. */
function busyTimes(plan: Plan, doneAt: PlanView['doneAt']): string[] {
  const jobs = timeSteps(plan)
    .filter((item) => item.step.workMin > 0 && doneAt[item.step.id] === undefined)
    .sort((a, b) => a.start - b.start)
  const found = jobs.flatMap((first, index) =>
    jobs
      .slice(index + 1)
      .filter((second) => second.start < first.workEnd)
      .map((second) => `"${first.step.label}" and "${second.step.label}" both need the cook at ${formatClock(second.start)}.`),
  )
  return found.slice(0, MAX_BUSY_TIMES)
}

function lateness(plan: Plan): string[] {
  return courseTimes(plan)
    .filter((course) => course.lateBy > 0)
    .map((course) => `The ${course.id} course will be ${course.lateBy} minutes late with these timings.`)
}

/** Steps in an area this kitchen does not have go on the counter, with a note for the model. */
function fitAreas(steps: Step[], areas: Plan['areas']): { steps: Step[]; notes: string[] } {
  const has = new Set(areas.map((area) => area.id))
  const notes: string[] = []
  const fitted = steps.map((step) => {
    const moveWork = !has.has(step.area)
    const moveThen = step.then !== undefined && !has.has(step.then.area)
    if (moveWork) notes.push(`Step "${step.id}" used the ${step.area}, which this kitchen does not have. It was put on the counter.`)
    if (step.then && moveThen) {
      notes.push(
        `The "${step.then.label}" part of step "${step.id}" used the ${step.then.area}, which this kitchen does not have. It was put on the counter.`,
      )
    }
    const then = step.then && moveThen ? { ...step.then, area: 'counter' } : step.then
    return { ...step, area: moveWork ? 'counter' : step.area, then }
  })
  return { steps: fitted, notes }
}

function rejected(view: PlanView, problems: string[]): EditResult {
  return { ok: false, view, message: 'Nothing was saved. Fix these problems and call the tool again.', problems, busyTimes: [] }
}

/** Checks a changed plan. Returns the saved view, or the reasons it was not saved. */
function finish(view: PlanView, plan: Plan, dishNames: Map<string, string>, message: string): EditResult {
  const wrongCourse = unknownCourses(plan.steps, plan.courses)
  if (wrongCourse.length > 0) return rejected(view, wrongCourse)
  const { steps: known, notes: linkNotes } = dropUnknownLinks(plan.steps)
  const { steps: fitted, notes: areaNotes } = fitAreas(known, plan.areas)
  const notes = [...linkNotes, ...areaNotes]
  const steps = linkEndings(fitted)
  const parsed = planSchema.safeParse({ ...plan, steps, dishes: dishesOf(steps, dishNames) })
  if (!parsed.success) return rejected(view, [...new Set(parsed.error.issues.map((issue) => issue.message))])
  const stepIds = new Set(steps.map((step) => step.id))
  const doneAt = Object.fromEntries(Object.entries(view.doneAt).filter(([id]) => stepIds.has(id)))
  return {
    ok: true,
    view: { ...view, plan: parsed.data, doneAt },
    message,
    problems: [...notes, ...lateness(parsed.data)],
    busyTimes: busyTimes(parsed.data, doneAt),
  }
}

function dishNamesOf(plan: Plan): Map<string, string> {
  return new Map(plan.dishes.map((dish) => [dish.id, dish.name]))
}

export function setMeal(view: PlanView, input: SetMealInput): EditResult {
  const repeated = input.courses.map((entry) => entry.course).filter((id, index, all) => all.indexOf(id) !== index)
  if (repeated.length > 0) {
    return rejected(view, [`Each course can be listed once, but ${repeated[0]} is listed more than once. Name its main dish only.`])
  }
  const old = view.plan
  const names = old ? dishNamesOf(old) : new Map<string, string>()
  const courses = input.courses.map((entry) => ({
    id: entry.course,
    name: entry.name,
    time: entry.time,
    serveStep: serveStepId(entry.course),
  }))
  const kept = (old?.steps ?? []).filter((step) => step.kind !== 'service')
  const serving = input.courses.map((entry) => {
    const before = old?.steps.find((step) => step.id === serveStepId(entry.course))
    names.set(slug(entry.name), entry.name)
    return { ...serveStep(entry.course, entry.name), after: before?.after ?? [] }
  })
  // The counter is always kept, because serving steps and steps with no area go there.
  const known = new Set(AREAS.map((area) => area.id))
  // An empty list, or one with a word that is not an area, is treated as not given.
  const given = input.areas?.length && input.areas.every((id) => known.has(id)) ? input.areas : null
  const wanted = new Set([...(given ?? old?.areas.map((area) => area.id) ?? known), 'counter'])
  const areas = AREAS.filter((area) => wanted.has(area.id))
  const plan: Plan = { meta: { deliveryTime: input.guestsArrive }, courses, areas, dishes: [], steps: [...kept, ...serving] }
  const result = finish(
    { ...view, guestsArrive: input.guestsArrive },
    plan,
    names,
    'Saved the course times and guest arrival. Do not call set_meal again unless they change.',
  )
  return result.ok ? result : { ...result, view }
}

export function addSteps(view: PlanView, input: AddStepsInput): EditResult {
  if (!view.plan) return rejected(view, ['There is no meal yet. Call set_meal first.'])
  const reserved = input.steps.filter((step) => step.id.startsWith('serve-')).map((step) => step.id)
  if (reserved.length > 0) return rejected(view, [`These ids are taken by the serving steps: ${reserved.join(', ')}. Use other ids.`])
  const names = dishNamesOf(view.plan)
  for (const step of input.steps) names.set(slug(step.dish), step.dish)
  const incoming = new Map(input.steps.map((step) => [step.id, toStep(step)]))
  const replaced = view.plan.steps.filter((step) => incoming.has(step.id)).length
  const untouched = view.plan.steps.filter((step) => !incoming.has(step.id))
  const plan = { ...view.plan, steps: [...untouched, ...incoming.values()] }
  const added = incoming.size - replaced
  return finish(view, plan, names, `Saved ${incoming.size} steps (${added} new, ${replaced} replaced). Do not send the same steps again.`)
}

function changeStep(view: PlanView, id: string, change: (step: Step, plan: Plan) => Step | string): EditResult {
  if (!view.plan) return rejected(view, ['There is no plan yet.'])
  const plan = view.plan
  const stepOrUndefined = plan.steps.find((step) => step.id === id)
  if (!stepOrUndefined) return rejected(view, [`No step has the id "${id}".`])
  const changed = change(stepOrUndefined, plan)
  if (typeof changed === 'string') return rejected(view, [changed])
  const steps = plan.steps.map((step) => (step.id === id ? changed : step))
  return finish(view, { ...plan, steps }, dishNamesOf(plan), `Saved the change to "${id}".`)
}

export function updateStep(view: PlanView, input: UpdateStepInput): EditResult {
  return changeStep(view, input.id, (step) => {
    if (typeof input.thenMin === 'number' && !step.then)
      return `Step "${step.id}" has no cooking or waiting after it, so thenMin cannot be set.`
    return {
      ...step,
      label: input.label ?? step.label,
      workMin: input.workMin ?? step.workMin,
      actions: input.actions && input.actions.length > 0 ? input.actions : step.actions,
      area: input.area ?? step.area,
      then: step.then && typeof input.thenMin === 'number' ? { ...step.then, min: input.thenMin } : step.then,
    }
  })
}

export function moveStep(view: PlanView, input: MoveStepInput): EditResult {
  return changeStep(view, input.id, (step, plan) => {
    if (step.kind === 'service')
      return `Step "${step.id}" is a serving step. Use set_course_time to move the ${step.anchor} course instead.`
    const cookBefore = plan.steps.find((other) => other.then?.kind === 'cook' && other.then.until === step.id)
    if (cookBefore) {
      return `Step "${step.id}" starts when the cooking in "${cookBefore.id}" ends. Move "${cookBefore.id}" or change its thenMin instead.`
    }
    return { ...step, offsetMin: step.offsetMin + input.minutesLater }
  })
}

export function removeSteps(view: PlanView, input: RemoveStepsInput): EditResult {
  if (!view.plan) return rejected(view, ['There is no plan yet.'])
  const serving = input.ids.filter((id) => view.plan?.steps.some((step) => step.id === id && step.kind === 'service'))
  if (serving.length > 0) return rejected(view, [`Serving steps cannot be removed: ${serving.join(', ')}.`])
  const gone = new Set(input.ids)
  const steps = view.plan.steps
    .filter((step) => !gone.has(step.id))
    .map((step) => ({ ...step, after: step.after.filter((id) => !gone.has(id)) }))
  return finish(view, { ...view.plan, steps }, dishNamesOf(view.plan), `Removed ${view.plan.steps.length - steps.length} steps.`)
}

export function setCourseTime(view: PlanView, input: SetCourseTimeInput): EditResult {
  if (!view.plan) return rejected(view, ['There is no plan yet.'])
  const courseOrUndefined = view.plan.courses.find((course) => course.id === input.course)
  if (!courseOrUndefined) return rejected(view, [`There is no ${input.course} course.`])
  const movedBy = parseClock(input.time) - parseClock(courseOrUndefined.time)
  const courses = view.plan.courses.map((course) => (course.id === input.course ? { ...course, time: input.time } : course))
  // A step that is already done stays where it was. Only the steps still to do move with the course.
  const steps = view.plan.steps.map((step) =>
    step.anchor === input.course && view.doneAt[step.id] !== undefined ? { ...step, offsetMin: step.offsetMin - movedBy } : step,
  )
  return finish(view, { ...view.plan, courses, steps }, dishNamesOf(view.plan), `The ${input.course} course is now at ${input.time}.`)
}
