import { describe, expect, it } from 'vitest'
import { EMPTY_VIEW, type PlanView, timeSteps } from '../shared/plan'
import { addSteps, moveStep, removeSteps, setCourseTime, setMeal, updateStep } from './planEdits'
import type { StepInput } from './toolSchemas'

const meal = { courses: [{ course: 'main' as const, name: 'Roast chicken', time: '14:00' }], guestsArrive: '12:30' }

const chickenIn: StepInput = {
  id: 'chicken-in',
  dish: 'Roast chicken',
  label: 'Chicken into the oven',
  area: 'oven',
  workMin: 5,
  actions: ['Put the chicken in the oven.'],
  course: 'main',
  minutesBeforeCourse: 130,
  after: [],
  then: { kind: 'cook', label: 'Chicken roasting', min: 90, area: 'oven', until: 'chicken-out' },
}

const chickenOut: StepInput = {
  id: 'chicken-out',
  dish: 'Roast chicken',
  label: 'Chicken out to rest',
  area: 'counter',
  workMin: 5,
  actions: ['Take the chicken out and cover it.'],
  course: 'main',
  minutesBeforeCourse: 35,
  after: [],
  then: { kind: 'wait', label: 'Chicken resting', min: 25, area: 'counter', until: 'serve-main' },
}

const gravy: StepInput = {
  id: 'gravy',
  dish: 'Gravy',
  label: 'Make the gravy',
  area: 'hob',
  workMin: 10,
  actions: ['Stir flour into the juices.', 'Add stock and simmer.'],
  course: 'main',
  minutesBeforeCourse: 15,
  after: [],
}

function planned(): PlanView {
  const withMeal = setMeal(EMPTY_VIEW, meal).view
  return addSteps(withMeal, { steps: [chickenIn, chickenOut, gravy] }).view
}

function startOf(view: PlanView, id: string): number | undefined {
  return view.plan ? timeSteps(view.plan).find((item) => item.step.id === id)?.start : undefined
}

describe('setMeal', () => {
  it('saves the guest arrival time and adds a serving step for each course', () => {
    const result = setMeal(EMPTY_VIEW, meal)
    expect(result.ok).toBe(true)
    expect(result.view.guestsArrive).toBe('12:30')
    expect(result.view.plan?.steps.map((step) => step.id)).toEqual(['serve-main'])
    expect(startOf(result.view, 'serve-main')).toBe(14 * 60)
  })

  it('uses all four kitchen areas when none are named', () => {
    expect(setMeal(EMPTY_VIEW, meal).view.plan?.areas.map((area) => area.id)).toEqual(['oven', 'hob', 'counter', 'fridge'])
  })

  it('keeps only the areas the cook has, and always the counter', () => {
    const result = setMeal(EMPTY_VIEW, { ...meal, areas: ['hob', 'oven'] })
    expect(result.view.plan?.areas.map((area) => area.id)).toEqual(['oven', 'hob', 'counter'])
  })

  it('moves a step to the counter when its area is not in this kitchen', () => {
    const noFridge = setMeal(EMPTY_VIEW, { ...meal, areas: ['oven', 'hob'] }).view
    const chill: StepInput = { ...gravy, id: 'chill', area: 'fridge', minutesBeforeCourse: 60 }
    const result = addSteps(noFridge, { steps: [chill] })
    expect(result.view.plan?.steps.find((step) => step.id === 'chill')?.area).toBe('counter')
    expect(result.problems).toEqual(['Step "chill" used the fridge, which this kitchen does not have. It was put on the counter.'])
  })

  it('treats an empty list of areas, or one with an unknown word, as not given', () => {
    const four = ['oven', 'hob', 'counter', 'fridge']
    expect(setMeal(EMPTY_VIEW, { ...meal, areas: [] }).view.plan?.areas.map((area) => area.id)).toEqual(four)
    expect(setMeal(EMPTY_VIEW, { ...meal, areas: ['oven', 'stove'] }).view.plan?.areas.map((area) => area.id)).toEqual(four)
  })

  it('keeps the kitchen areas when the meal is set again without them', () => {
    const noFridge = setMeal(EMPTY_VIEW, { ...meal, areas: ['oven', 'hob'] }).view
    expect(setMeal(noFridge, meal).view.plan?.areas.map((area) => area.id)).toEqual(['oven', 'hob', 'counter'])
  })

  it('names the part of a step that was moved to the counter', () => {
    const noOven = setMeal(EMPTY_VIEW, { ...meal, areas: ['hob'] }).view
    const bake: StepInput = {
      ...gravy,
      id: 'bake',
      minutesBeforeCourse: 60,
      then: { kind: 'wait', label: 'Baking', min: 30, area: 'oven' },
    }
    expect(addSteps(noOven, { steps: [bake] }).problems).toEqual([
      'The "Baking" part of step "bake" used the oven, which this kitchen does not have. It was put on the counter.',
    ])
  })

  it('does not report a busy time with a step that is already done', () => {
    const clash: StepInput = { ...gravy, id: 'peas', label: 'Boil the peas', minutesBeforeCourse: 10 }
    const done = { ...planned(), doneAt: { gravy: 13 * 60 + 50 } }
    expect(addSteps(done, { steps: [clash] }).busyTimes).toEqual([])
  })

  it('lists only the first three busy times', () => {
    const at = (id: string): StepInput => ({ ...gravy, id, label: id, minutesBeforeCourse: 15 })
    const result = addSteps(planned(), { steps: [at('a'), at('b'), at('c')] })
    expect(result.busyTimes).toEqual([
      '"Make the gravy" and "a" both need the cook at 13:45.',
      '"Make the gravy" and "b" both need the cook at 13:45.',
      '"Make the gravy" and "c" both need the cook at 13:45.',
    ])
  })

  it('reports a busy time when two hands-on steps need the cook at once', () => {
    const clash: StepInput = { ...gravy, id: 'peas', label: 'Boil the peas', minutesBeforeCourse: 10 }
    const result = addSteps(planned(), { steps: [clash] })
    expect(result.ok).toBe(true)
    expect(result.problems).toEqual([])
    expect(result.busyTimes).toEqual(['"Make the gravy" and "Boil the peas" both need the cook at 13:50.'])
  })

  it('keeps the cooking steps when the meal is set a second time', () => {
    const again = setMeal(planned(), { ...meal, guestsArrive: '12:45' })
    expect(again.view.guestsArrive).toBe('12:45')
    expect(again.view.plan?.steps.map((step) => step.id).sort()).toEqual(['chicken-in', 'chicken-out', 'gravy', 'serve-main'])
  })
})

describe('setMeal checks', () => {
  it('rejects a course that is listed twice', () => {
    const twice = { ...meal, courses: [...meal.courses, { course: 'main' as const, name: 'Roast potatoes', time: '14:00' }] }
    expect(setMeal(EMPTY_VIEW, twice).problems).toEqual([
      'Each course can be listed once, but main is listed more than once. Name its main dish only.',
    ])
  })
})

describe('addSteps', () => {
  it('refuses steps before the meal is set', () => {
    const result = addSteps(EMPTY_VIEW, { steps: [gravy] })
    expect(result.ok).toBe(false)
    expect(result.problems).toEqual(['There is no meal yet. Call set_meal first.'])
  })

  it('places each step at its minutes before the course', () => {
    const view = planned()
    expect(startOf(view, 'chicken-in')).toBe(14 * 60 - 130)
    expect(startOf(view, 'gravy')).toBe(14 * 60 - 15)
  })

  it('starts the step that ends a cook when the cooking time is up', () => {
    expect(startOf(planned(), 'chicken-out')).toBe(14 * 60 - 130 + 5 + 90)
  })

  it('makes the step that ends a cook wait for it, even when the model forgot to say so', () => {
    const out = planned().plan?.steps.find((step) => step.id === 'chicken-out')
    expect(out?.after).toEqual(['chicken-in'])
  })

  it('replaces a step that is sent twice, so the plan has no copies', () => {
    const twice = addSteps(planned(), { steps: [gravy] })
    expect(twice.message).toBe('Saved 1 steps (0 new, 1 replaced). Do not send the same steps again.')
    expect(twice.view.plan?.steps.filter((step) => step.id === 'gravy')).toHaveLength(1)
  })

  it('saves a step that waits for a step that does not exist, and says the link was ignored', () => {
    const result = addSteps(setMeal(EMPTY_VIEW, meal).view, { steps: [{ ...gravy, after: ['missing'] }] })
    expect(result.ok).toBe(true)
    expect(result.view.plan?.steps.find((step) => step.id === 'gravy')?.after).toEqual([])
    expect(result.problems).toEqual(['Step "gravy" waits for "missing", but no step has that id. That link was ignored.'])
  })

  it('accepts null where the model should have left a field out', () => {
    const sloppy: StepInput = { ...gravy, actions: [], after: null, then: null }
    const result = addSteps(setMeal(EMPTY_VIEW, meal).view, { steps: [sloppy] })
    expect(result.ok).toBe(true)
    expect(result.view.plan?.steps.find((step) => step.id === 'gravy')?.actions).toEqual(['Make the gravy'])
  })

  it('serves at the course time when something cooks right up to serving', () => {
    const roast: StepInput = {
      ...gravy,
      id: 'roast',
      minutesBeforeCourse: 60,
      then: { kind: 'cook', label: 'Roasting', min: 40, area: 'oven', until: 'serve-main' },
    }
    const result = addSteps(setMeal(EMPTY_VIEW, meal).view, { steps: [roast] })
    expect(startOf(result.view, 'serve-main')).toBe(14 * 60)
  })

  it('draws something that cooks until serving up to the course time, even past its minutes', () => {
    const roast: StepInput = {
      ...gravy,
      id: 'roast',
      minutesBeforeCourse: 90,
      then: { kind: 'cook', label: 'Roasting', min: 40, area: 'oven', until: 'serve-main' },
    }
    const view = addSteps(setMeal(EMPTY_VIEW, meal).view, { steps: [roast] }).view
    const timed = view.plan ? timeSteps(view.plan).find((item) => item.step.id === 'roast') : undefined
    expect([timed?.workEnd, timed?.thenEnd]).toEqual([12 * 60 + 40, 14 * 60])
  })

  it('keeps a cook that names no ending step as a timed wait', () => {
    const noEnd: StepInput = { ...chickenIn, then: { kind: 'cook', label: null, min: 90, area: null, until: null } }
    const result = addSteps(setMeal(EMPTY_VIEW, meal).view, { steps: [noEnd] })
    expect(result.ok).toBe(true)
    expect(result.view.plan?.steps.find((step) => step.id === 'chicken-in')?.then).toEqual({
      kind: 'wait',
      label: 'Chicken into the oven',
      doing: 'Chicken into the oven',
      area: 'oven',
      min: 90,
    })
  })

  it('rejects a step for a course that the meal does not have, and saves nothing', () => {
    const before = setMeal(EMPTY_VIEW, meal).view
    const result = addSteps(before, { steps: [{ ...gravy, course: 'pudding' }] })
    expect(result.ok).toBe(false)
    expect(result.view).toBe(before)
    expect(result.problems).toEqual(['Step "gravy" is for the pudding course, but set_meal did not include it.'])
  })

  it('warns when the course will be late', () => {
    const slow = addSteps(setMeal(EMPTY_VIEW, meal).view, { steps: [{ ...chickenIn, minutesBeforeCourse: 60 }, chickenOut] })
    expect(slow.problems).toEqual(['The main course will be 65 minutes late with these timings.'])
  })
})

describe('updateStep', () => {
  it('makes the cooking longer and moves the step that ends it', () => {
    const result = updateStep(planned(), { id: 'chicken-in', thenMin: 100 })
    expect(result.ok).toBe(true)
    expect(startOf(result.view, 'chicken-out')).toBe(14 * 60 - 130 + 5 + 100)
  })

  it('rejects a cooking time for a step that has no cooking', () => {
    const result = updateStep(planned(), { id: 'gravy', thenMin: 10 })
    expect(result.problems).toEqual(['Step "gravy" has no cooking or waiting after it, so thenMin cannot be set.'])
  })

  it('rejects an id that is not in the plan', () => {
    expect(updateStep(planned(), { id: 'nope', label: 'x' }).problems).toEqual(['No step has the id "nope".'])
  })
})

describe('moveStep', () => {
  it('moves a step later by the minutes given', () => {
    const result = moveStep(planned(), { id: 'gravy', minutesLater: 5 })
    expect(startOf(result.view, 'gravy')).toBe(14 * 60 - 10)
  })

  it('refuses to move a serving step and points at the course time', () => {
    expect(moveStep(planned(), { id: 'serve-main', minutesLater: 15 }).problems).toEqual([
      'Step "serve-main" is a serving step. Use set_course_time to move the main course instead.',
    ])
  })

  it('explains that a step which ends a cook cannot be moved on its own', () => {
    const result = moveStep(planned(), { id: 'chicken-out', minutesLater: 5 })
    expect(result.problems).toEqual([
      'Step "chicken-out" starts when the cooking in "chicken-in" ends. Move "chicken-in" or change its thenMin instead.',
    ])
  })
})

describe('removeSteps', () => {
  it('removes a step and forgets its done time', () => {
    const view = { ...planned(), doneAt: { gravy: 830 } }
    const result = removeSteps(view, { ids: ['gravy'] })
    expect(result.view.plan?.steps.map((step) => step.id).sort()).toEqual(['chicken-in', 'chicken-out', 'serve-main'])
    expect(result.view.doneAt).toEqual({})
  })

  it('refuses to remove a serving step', () => {
    expect(removeSteps(planned(), { ids: ['serve-main'] }).problems).toEqual(['Serving steps cannot be removed: serve-main.'])
  })
})

describe('setCourseTime', () => {
  it('moves the course and the steps tied to it', () => {
    const result = setCourseTime(planned(), { course: 'main', time: '14:10' })
    expect(startOf(result.view, 'serve-main')).toBe(14 * 60 + 10)
    expect(startOf(result.view, 'gravy')).toBe(14 * 60 - 5)
  })

  it('leaves a step that is already done where it was', () => {
    const view = { ...planned(), doneAt: { 'chicken-in': 11 * 60 + 50 } }
    const result = setCourseTime(view, { course: 'main', time: '14:10' })
    expect(startOf(result.view, 'chicken-in')).toBe(14 * 60 - 130)
    expect(startOf(result.view, 'gravy')).toBe(14 * 60 - 5)
  })
})
