// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readNow, useClock } from './clock'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 25, 9, 30, 40))
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.useRealTimers()
})

const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms))

describe('useClock', () => {
  it('gives the real time in whole minutes and moves by itself', () => {
    const { result } = renderHook(() => useClock())
    expect(result.current.now).toBe(570)
    expect(result.current.isDemo).toBe(false)
    tick(60_000)
    expect(result.current.now).toBe(571)
  })

  it('stays at the demo time', () => {
    const { result } = renderHook(() => useClock())
    act(() => result.current.setDemoTime(680))
    tick(600_000)
    expect(result.current.now).toBe(680)
    expect(result.current.isDemo).toBe(true)
    expect(readNow()).toBe(680)
  })

  it('keeps the demo time after a reload', () => {
    const first = renderHook(() => useClock())
    act(() => first.result.current.setDemoTime(680))
    first.unmount()
    expect(renderHook(() => useClock()).result.current.now).toBe(680)
  })

  it('goes back to the real time', () => {
    const { result } = renderHook(() => useClock())
    act(() => result.current.setDemoTime(680))
    act(() => result.current.goRealTime())
    expect(result.current.now).toBe(570)
    expect(result.current.isDemo).toBe(false)
  })
})
