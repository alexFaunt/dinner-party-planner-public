import type { Plan, Step } from '../shared/engine'
import type { PlanView } from '../shared/plan'
import { AREAS } from '../shared/plan'

// A small plan for tests. Course is at 14:00, so a step's start is 14:00 plus its offset.
export function testStep(id: string, offsetMin: number, extra: Partial<Step> = {}): Step {
  return {
    id,
    dish: 'soup',
    anchor: 'main',
    offsetMin,
    workMin: 10,
    label: id,
    ingredients: [],
    actions: [`Do ${id}`],
    area: 'counter',
    after: [],
    kind: 'prep',
    flex: 'early',
    ...extra,
  }
}

export function testView(steps: Step[], extra: Partial<PlanView> = {}): PlanView {
  const plan: Plan = {
    meta: { deliveryTime: '09:00' },
    courses: [{ id: 'main', name: 'Roast chicken', time: '14:00', serveStep: 'serve-main' }],
    areas: AREAS,
    dishes: [{ id: 'soup', name: 'Leek soup' }],
    steps,
  }
  return { plan, guestsArrive: '12:30', doneAt: {}, cookingStartedAt: null, ...extra }
}
