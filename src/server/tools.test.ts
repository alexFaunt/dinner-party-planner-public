import { describe, expect, it } from 'vitest'
import { EMPTY_VIEW, type PlanView } from '../shared/plan'
import type { StepInput } from './toolSchemas'
import { planTools } from './tools'

const meal = { courses: [{ course: 'main' as const, name: 'Roast chicken', time: '14:00' }], guestsArrive: '12:30' }

const gravy: StepInput = {
  id: 'gravy',
  dish: 'Gravy',
  label: 'Make the gravy',
  area: 'hob',
  workMin: 10,
  actions: ['Stir flour into the juices.'],
  course: 'main',
  minutesBeforeCourse: 15,
  after: [],
}

const peas: StepInput = { ...gravy, id: 'peas', dish: 'Peas', label: 'Boil the peas', minutesBeforeCourse: 10 }

const callOptions = { toolCallId: 'call-1', messages: [], context: {} }

function toolsOnOnePlan() {
  let view: PlanView = EMPTY_VIEW
  return planTools({
    read: () => view,
    write: (next) => {
      view = next
    },
    startCooking: () => 'Cooking started at 10:00.',
  })
}

describe('planTools', () => {
  it('tells the model about clashing steps when steps are added', async () => {
    const tools = toolsOnOnePlan()
    await tools.set_meal.execute?.(meal, callOptions)
    const result = await tools.add_steps.execute?.({ steps: [gravy, peas] }, callOptions)
    expect(result).toEqual({
      ok: true,
      message: 'Saved 2 steps (2 new, 0 replaced). Do not send the same steps again.',
      problems: [],
      busyTimes: ['"Make the gravy" and "Boil the peas" both need the cook at 13:50.'],
    })
  })

  it('does not repeat the clashing steps after a small edit, so the model does not keep moving steps', async () => {
    const tools = toolsOnOnePlan()
    await tools.set_meal.execute?.(meal, callOptions)
    await tools.add_steps.execute?.({ steps: [gravy, peas] }, callOptions)
    const result = await tools.update_step.execute?.({ id: 'peas', label: 'Boil the frozen peas' }, callOptions)
    expect(result).toEqual({ ok: true, message: 'Saved the change to "peas".', problems: [] })
  })
})
