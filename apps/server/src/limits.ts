/** Counts attempts per key inside a fixed window, for example failed sign-ins per address. */
export class AttemptLimiter {
  private readonly entries = new Map<string, { count: number; resetAt: number }>()

  constructor(readonly limit: number, readonly windowMs: number) {}

  /** Milliseconds until the key may try again, or 0 when it may try now. */
  retryAfter(key: string, now: number) {
    const entry = this.entries.get(key)
    if (!entry || entry.resetAt <= now) return 0
    return entry.count >= this.limit ? entry.resetAt - now : 0
  }

  hit(key: string, now: number) {
    if (this.entries.size >= 10_000) this.prune(now)
    const entry = this.entries.get(key)
    if (!entry || entry.resetAt <= now) this.entries.set(key, { count: 1, resetAt: now + this.windowMs })
    else entry.count++
  }

  clear(key: string) {
    this.entries.delete(key)
  }

  private prune(now: number) {
    for (const [key, entry] of this.entries) if (entry.resetAt <= now) this.entries.delete(key)
    // Under a flood of distinct keys, forgetting old counters is better than growing without bound.
    if (this.entries.size >= 10_000) this.entries.clear()
  }
}

export class GateFullError extends Error {}

/**
 * Runs at most `concurrency` tasks at once and lets up to `queueLimit` more wait their turn.
 * Password hashing uses it so a burst of sign-ins is served in order instead of being refused.
 */
export class Gate {
  private running = 0
  private readonly waiting: (() => void)[] = []

  constructor(readonly concurrency: number, readonly queueLimit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.concurrency) {
      if (this.waiting.length >= this.queueLimit) throw new GateFullError('Hàng đợi đã đầy.')
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    } else {
      this.running++
    }
    try {
      return await task()
    } finally {
      const next = this.waiting.shift()
      // The slot passes straight to the next waiter, so `running` only drops when nobody waits.
      if (next) next()
      else this.running--
    }
  }
}

/** Live counts per key, such as open sockets per client address. */
export class Tally {
  private readonly counts = new Map<string, number>()

  count(key: string) { return this.counts.get(key) ?? 0 }

  add(key: string) { this.counts.set(key, this.count(key) + 1) }

  remove(key: string) {
    const next = this.count(key) - 1
    if (next > 0) this.counts.set(key, next)
    else this.counts.delete(key)
  }
}

/** Reads a positive integer setting from the environment, falling back to `fallback`. */
export function positiveSetting(name: string, fallback: number, env: NodeJS.ProcessEnv = process.env) {
  const value = Number(env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}
