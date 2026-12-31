// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Chart } from './Chart'
import { testStep, testView } from './testPlan'

afterEach(cleanup)

const steps = [
  testStep('Chop leeks', -180),
  testStep('Roast', -90, { area: 'oven', then: { kind: 'wait', label: 'Roasting', doing: 'Roasting', area: 'oven', min: 30 } }),
]
const noop = () => {}
const props = { view: testView(steps), now: 665, onStart: noop, onDone: noop, onMoreTime: noop }
const cooking = testView(steps, { cookingStartedAt: 600 })
const card = (label: string) => screen.getByRole('region', { name: `${label} details` })

describe('Chart', () => {
  it('shows each bar as a button named after the step', () => {
    render(<Chart {...props} />)
    for (const name of ['Chop leeks', 'Roast', 'Roasting']) expect(screen.getByRole('button', { name }).textContent).toBe(name)
  })

  it('opens a card with the actions when a bar is clicked, and closes it again', async () => {
    render(<Chart {...props} />)
    const chop = screen.getByRole('button', { name: 'Chop leeks' })
    await userEvent.click(chop)
    expect(
      within(card('Chop leeks'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Do Chop leeks'])
    await userEvent.click(chop)
    expect(screen.queryByRole('region', { name: 'Chop leeks details' })).toBe(null)
  })

  it('still opens by itself after being opened and closed before its time', async () => {
    const { rerender } = render(<Chart {...props} />)
    await userEvent.click(screen.getByRole('button', { name: 'Chop leeks' }))
    await userEvent.click(screen.getByRole('button', { name: 'Chop leeks' }))
    rerender(<Chart {...props} view={cooking} />)
    expect(screen.getByRole('button', { name: 'Chop leeks' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('hides Done and Need more time before cooking starts', async () => {
    render(<Chart {...props} />)
    await userEvent.click(screen.getByRole('button', { name: 'Chop leeks' }))
    expect(screen.queryByRole('button', { name: 'Done' })).toBe(null)
    expect(screen.queryByRole('button', { name: 'Need more time' })).toBe(null)
  })

  it('sends the step id for Done and Need more time', async () => {
    const onDone = vi.fn()
    const onMoreTime = vi.fn()
    render(<Chart {...props} view={cooking} onDone={onDone} onMoreTime={onMoreTime} />)
    await userEvent.click(within(card('Chop leeks')).getByRole('button', { name: 'Done' }))
    await userEvent.click(within(card('Chop leeks')).getByRole('button', { name: 'Need more time' }))
    expect(onDone.mock.calls).toEqual([['Chop leeks']])
    expect(onMoreTime.mock.calls).toEqual([['Chop leeks', 'work']])
  })

  it('offers only Need more time on the bar that runs by itself', async () => {
    const onMoreTime = vi.fn()
    render(<Chart {...props} view={cooking} onMoreTime={onMoreTime} />)
    await userEvent.click(screen.getByRole('button', { name: 'Roasting' }))
    expect(within(card('Roasting')).queryByRole('button', { name: 'Done' })).toBe(null)
    await userEvent.click(within(card('Roasting')).getByRole('button', { name: 'Need more time' }))
    expect(onMoreTime.mock.calls).toEqual([['Roast', 'then']])
  })

  it('starts cooking, then shows when cooking began', async () => {
    const onStart = vi.fn()
    const { rerender } = render(<Chart {...props} onStart={onStart} />)
    await userEvent.click(screen.getByRole('button', { name: 'Start cooking' }))
    expect(onStart.mock.calls.length).toBe(1)
    rerender(<Chart {...props} view={cooking} />)
    expect(screen.queryByRole('button', { name: 'Start cooking' })).toBe(null)
    expect(screen.getByText('Cooking since 10:00').textContent).toBe('Cooking since 10:00')
  })
})
