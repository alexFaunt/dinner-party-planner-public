import { describe, expect, it } from 'vitest'
import { buildChart, type ChartBar, type ChartModel } from './chartModel'
import { testStep, testView } from './testPlan'

const options = { zoom: 1, picked: null, closed: [] }

function build(...args: Parameters<typeof buildChart>): ChartModel {
  const model = buildChart(...args)
  if (!model) throw new Error('no chart')
  return model
}

function bar(model: ChartModel, key: string): ChartBar {
  const found = model.lanes.flatMap((lane) => lane.rows.flat()).find((item) => item.key === key)
  if (!found) throw new Error(`no bar ${key}`)
  return found
}

const rowsOf = (model: ChartModel, lane: string) =>
  model.lanes.find((item) => item.id === lane)?.rows.map((row) => row.map((item) => item.key))

// "roast" is hands-on 11:00 to 11:10, then roasts until "out" starts at 12:00.
const roast = testStep('roast', -180, {
  area: 'oven',
  then: { kind: 'cook', label: 'roasting', doing: 'roasting', area: 'oven', min: 50, until: 'out' },
})
const out = testStep('out', -120, { after: ['roast'] })
// "rest" has a wait that no step ends: 11:00 to 11:10, then until 11:40.
const rest = testStep('rest', -180, { then: { kind: 'wait', label: 'resting', doing: 'resting', area: 'fridge', min: 30 } })

describe('buildChart', () => {
  it('draws nothing without a plan', () => {
    expect(buildChart({ plan: null, guestsArrive: null, doneAt: {}, cookingStartedAt: null }, 600, options)).toBe(null)
  })

  it('puts overlapping bars in one lane on separate rows', () => {
    const model = build(testView([testStep('a', -180), testStep('b', -175), testStep('c', -60)]), 600, options)
    expect(rowsOf(model, 'counter')).toEqual([['a:work', 'c:work'], ['b:work']])
    expect(model.lanes.map((lane) => lane.name)).toEqual(['Oven', 'Hob', 'Counter', 'Fridge'])
  })

  it('draws a lane only for the areas the kitchen has', () => {
    const view = testView([testStep('a', -180)])
    if (!view.plan) throw new Error('The test view has no plan.')
    const noFridge = { ...view, plan: { ...view.plan, areas: view.plan.areas.filter((area) => area.id !== 'fridge') } }
    expect(build(noFridge, 600, options).lanes.map((lane) => lane.name)).toEqual(['Oven', 'Hob', 'Counter'])
  })

  it('gives a step with no hands-on time a bar wide enough to click', () => {
    const model = build(testView([testStep('a', -180, { workMin: 0 })]), 600, options)
    expect(bar(model, 'a:work').width).toBe(16)
  })

  it('draws a second bar for what happens after the hands-on work', () => {
    const model = build(testView([roast, out]), 600, options)
    const then = bar(model, 'roast:then')
    expect([then.label, then.area, then.from, then.to, then.untilLabel]).toEqual(['roasting', 'oven', 670, 720, 'out'])
  })

  it('works out the state of a hands-on bar', () => {
    const view = testView([testStep('a', -180)])
    const cooking = { ...view, cookingStartedAt: 600 }
    const state = (input: typeof view, now: number) => bar(build(input, now, options), 'a:work').state
    expect(state(view, 700)).toBe('todo')
    expect(state(cooking, 659)).toBe('todo')
    expect(state(cooking, 660)).toBe('run')
    expect(state(cooking, 670)).toBe('run')
    expect(state(cooking, 671)).toBe('late')
    expect(state({ ...cooking, doneAt: { a: 665 } }, 700)).toBe('done')
  })

  it('works out the state of a bar that another step ends', () => {
    const view = testView([roast, out], { cookingStartedAt: 600 })
    const state = (doneAt: Record<string, number>, now: number) => bar(build({ ...view, doneAt }, now, options), 'roast:then').state
    expect(state({}, 700)).toBe('todo')
    expect(state({}, 721)).toBe('late')
    expect(state({ roast: 670 }, 700)).toBe('run')
    expect(state({ roast: 670 }, 721)).toBe('late')
    expect(state({ roast: 670, out: 715 }, 716)).toBe('done')
  })

  it('works out the state of a bar that no step ends', () => {
    const view = testView([rest], { cookingStartedAt: 600 })
    const state = (doneAt: Record<string, number>, now: number) => bar(build({ ...view, doneAt }, now, options), 'rest:then').state
    expect(state({}, 800)).toBe('todo')
    expect(state({ rest: 670 }, 690)).toBe('run')
    expect(state({ rest: 670 }, 700)).toBe('done')
  })

  it('opens the running bar under the now line once cooking has started', () => {
    const view = testView([testStep('a', -180)])
    expect(bar(build(view, 665, options), 'a:work').open).toBe(false)
    const cooking = { ...view, cookingStartedAt: 600 }
    expect(bar(build(cooking, 665, options), 'a:work').open).toBe(true)
    expect(bar(build(cooking, 665, { ...options, closed: ['a:work'] }), 'a:work').open).toBe(false)
    expect(bar(build(view, 600, { ...options, picked: 'a:work' }), 'a:work').open).toBe(true)
  })

  it('marks each course and when guests arrive', () => {
    const model = build(testView([testStep('serve-main', 0)]), 600, options)
    expect(model.markers.map((marker) => [marker.label, marker.time, marker.late])).toEqual([
      ['Guests arrive 12:30', 750, false],
      ['Main 14:00', 840, false],
    ])
  })

  it('flags a course that is running late', () => {
    const steps = [testStep('slow', -30, { workMin: 40 }), testStep('serve-main', 0, { after: ['slow'] })]
    const model = build(testView(steps, { guestsArrive: null }), 600, options)
    expect(model.markers.map((marker) => [marker.label, marker.late])).toEqual([['Main 14:10 · 10 min late', true]])
  })

  it('shows from the half hour before the first thing to the half hour after the last', () => {
    const model = build(testView([testStep('a', -165)], { guestsArrive: null }), 600, options)
    expect([model.start, model.end]).toEqual([660, 840])
    expect(model.nowX).toBe(null)
  })

  it('stretches the time range to show now once cooking has started', () => {
    const model = build(testView([testStep('a', -165)], { cookingStartedAt: 600 }), 600, options)
    expect([model.start, model.nowX]).toEqual([600, 0])
  })
})
