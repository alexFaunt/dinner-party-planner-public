import { describe, expect, it } from 'vitest'
import { needsModel } from './doneRule'

describe('needsModel', () => {
  it('always asks the model when the cook needs more time', () => {
    expect(needsModel({ kind: 'more-time', plannedEnd: 600, at: 600, isBoundary: false })).toBe(true)
  })

  it('does not ask the model when a step that does not start or end cooking is done on time', () => {
    expect(needsModel({ kind: 'done', plannedEnd: 600, at: 603, isBoundary: false })).toBe(false)
  })

  it('does not ask the model when a step that does not start or end cooking is done early', () => {
    expect(needsModel({ kind: 'done', plannedEnd: 600, at: 540, isBoundary: false })).toBe(false)
  })

  it('asks the model when any step is done more than 5 minutes late', () => {
    expect(needsModel({ kind: 'done', plannedEnd: 600, at: 606, isBoundary: false })).toBe(true)
  })

  it('asks the model when food goes into the oven more than 5 minutes early', () => {
    expect(needsModel({ kind: 'done', plannedEnd: 600, at: 590, isBoundary: true })).toBe(true)
  })

  it('does not ask the model when food goes into the oven within 5 minutes of the plan', () => {
    expect(needsModel({ kind: 'done', plannedEnd: 600, at: 596, isBoundary: true })).toBe(false)
  })

  it('asks the model when the planned time is not known', () => {
    expect(needsModel({ kind: 'done', plannedEnd: Number.NaN, at: 600, isBoundary: false })).toBe(true)
  })
})
