// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Landing } from './Landing'

afterEach(cleanup)

describe('Landing', () => {
  it('has the demo footer', () => {
    render(<Landing createChat={async () => 'abc'} />)
    expect(screen.getByRole('contentinfo').textContent).toBe('For demonstration purposes only, not to be deployed.')
  })

  it('creates a chat and goes to it', async () => {
    const createChat = vi.fn(async () => 'abc')
    const goTo = vi.fn()
    render(<Landing createChat={createChat} goTo={goTo} />)
    await userEvent.click(screen.getByRole('button', { name: 'Start chat' }))
    expect(createChat.mock.calls.length).toBe(1)
    await waitFor(() => expect(goTo.mock.calls).toEqual([['/c/abc']]))
  })

  it('says so when a chat cannot be started', async () => {
    render(<Landing createChat={() => Promise.reject(new Error('down'))} />)
    await userEvent.click(screen.getByRole('button', { name: 'Start chat' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Could not start a chat. Try again.')
  })
})
