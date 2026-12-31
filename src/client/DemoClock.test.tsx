// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DemoClock } from './DemoClock'

afterEach(cleanup)

describe('DemoClock', () => {
  it('sets the demo time', () => {
    const onSet = vi.fn()
    render(<DemoClock now={570} isDemo={false} onSet={onSet} onRealTime={() => {}} />)
    const input = screen.getByLabelText<HTMLInputElement>('Demo time')
    expect(input.value).toBe('09:30')
    fireEvent.change(input, { target: { value: '11:20' } })
    expect(onSet.mock.calls).toEqual([[680]])
  })

  it('goes back to real time', async () => {
    const onRealTime = vi.fn()
    render(<DemoClock now={680} isDemo onSet={() => {}} onRealTime={onRealTime} />)
    await userEvent.click(screen.getByRole('button', { name: 'Real time' }))
    expect(onRealTime.mock.calls.length).toBe(1)
  })
})
