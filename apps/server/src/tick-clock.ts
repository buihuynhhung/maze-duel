import { tickMs } from '@maze-duel/core'

/** The most simulation ticks one timer callback may run when the process falls behind. */
export const maxCatchUpTicks = 5

export type DueTicks = {
  /** Timestamps to advance the rooms with, oldest first. */
  ticks: number[]
  /** When the following tick becomes due. */
  nextTick: number
  /** Ticks dropped because the server stalled for longer than the catch-up budget. */
  skipped: number
}

/**
 * Plans the ticks owed at `now`. After a stall (GC, a blocked SQLite write, a suspended VM)
 * the oldest overdue ticks are dropped instead of replayed in a burst, so players see the game
 * hold still rather than jump, and the timestamps given to the rooms stay close to real time.
 */
export function dueTicks(now: number, nextTick: number, step = tickMs, limit = maxCatchUpTicks): DueTicks {
  if (now < nextTick) return { ticks: [], nextTick, skipped: 0 }
  const due = Math.floor((now - nextTick) / step) + 1
  const skipped = Math.max(0, due - limit)
  const ticks = Array.from({ length: due - skipped }, (_, i) => nextTick + (skipped + i) * step)
  return { ticks, nextTick: nextTick + due * step, skipped }
}
