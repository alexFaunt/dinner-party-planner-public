import { useSyncExternalStore } from 'react'

const KEY = 'demo-time'
const listeners = new Set<() => void>()

function readDemoTime(): number | null {
  const saved = sessionStorage.getItem(KEY)
  const minutes = saved === null ? Number.NaN : Number(saved)
  return Number.isInteger(minutes) ? minutes : null
}

/** Minutes since local midnight. A demo time wins over the real time. */
export function readNow(): number {
  const date = new Date()
  return readDemoTime() ?? date.getHours() * 60 + date.getMinutes()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const timer = setInterval(listener, 1000)
  return () => {
    listeners.delete(listener)
    clearInterval(timer)
  }
}

const changed = () => {
  for (const listener of listeners) listener()
}

function setDemoTime(minutes: number) {
  sessionStorage.setItem(KEY, String(minutes))
  changed()
}

function goRealTime() {
  sessionStorage.removeItem(KEY)
  changed()
}

/** The one clock for the whole page. */
export function useClock() {
  const now = useSyncExternalStore(subscribe, readNow)
  const isDemo = useSyncExternalStore(subscribe, () => readDemoTime() !== null)
  return { now, isDemo, setDemoTime, goRealTime }
}
