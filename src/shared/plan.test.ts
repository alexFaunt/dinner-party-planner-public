import { describe, expect, it } from 'vitest'
import { planSchema } from './engine'
import { EMPTY_VIEW, isBoundaryStep, summarisePlan } from './plan'

const plan = planSchema.parse({
  meta: { deliveryTime: '12:30' },
  courses: [{ id: 'main', name: 'Roast chicken', time: '14:00', serveStep: 'serve-main' }],
  areas: [{ id: 'oven', name: 'Oven', temp: '' }],
  dishes: [{ id: 'roast-chicken', name: 'Roast chicken' }],
  steps: [
    {
      id: 'chicken-in',
      dish: 'roast-chicken',
      anchor: 'main',
      offsetMin: -120,
      workMin: 5,
      label: 'Chicken into the oven',
      ingredients: [],
      actions: ['Put it in.'],
      area: 'oven',
      after: [],
      kind: 'prep',
      flex: 'early',
      then: { kind: 'wait', label: 'Roasting', doing: 'Roasting', area: 'oven', min: 90 },
    },
    {
      id: 'serve-main',
      dish: 'roast-chicken',
      anchor: 'main',
      offsetMin: 0,
      workMin: 5,
      label: 'Serve the roast chicken',
      ingredients: [],
      actions: ['Plate up.'],
      area: 'counter',
      after: [],
      kind: 'service',
      flex: 'late',
    },
  ],
})

describe('summarisePlan', () => {
  it('tells the model the time and that there is no plan yet', () => {
    expect(summarisePlan(EMPTY_VIEW, 9 * 60 + 5)).toBe('The time now is 09:05. Cooking has not started.\nThere is no plan yet.')
  })

  it('says when the time is not known', () => {
    expect(summarisePlan(EMPTY_VIEW, null)).toBe('The time now is not known. Cooking has not started.\nThere is no plan yet.')
  })

  it('lists the courses and one line for each step, with done times', () => {
    const view = { plan, guestsArrive: '12:30', doneAt: { 'chicken-in': 12 * 60 + 2 }, cookingStartedAt: 11 * 60 + 55 }
    expect(summarisePlan(view, 12 * 60 + 10).split('\n')).toEqual([
      'The time now is 12:10. Cooking started at 11:55.',
      'Guests arrive 12:30. Courses: main 14:00 (Roast chicken).',
      'Steps (id | starts | hands-on | then | area | waits for | status | title):',
      'chicken-in | 12:00 | 5m hands-on | then wait 90m | oven | after nothing | done 12:02 | Chicken into the oven',
      'serve-main | 14:00 | 5m hands-on | no wait | counter | after nothing | not done | Serve the roast chicken',
    ])
  })
})

describe('isBoundaryStep', () => {
  it('is true for a step that starts cooking or waiting', () => {
    expect(isBoundaryStep(plan, 'chicken-in')).toBe(true)
  })

  it('is true for a step that ends cooking', () => {
    const [chickenIn, serve] = plan.steps
    if (!chickenIn?.then || !serve) throw new Error('The test plan is missing a step.')
    const ending = { ...plan, steps: [{ ...chickenIn, then: { ...chickenIn.then, until: 'serve-main' } }, serve] }
    expect(isBoundaryStep(ending, 'serve-main')).toBe(true)
  })

  it('is false for a step with nothing running after it', () => {
    expect(isBoundaryStep(plan, 'serve-main')).toBe(false)
  })
})
