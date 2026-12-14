import { describe, expect, it } from 'vitest'
import { AttemptLimiter, Gate, GateFullError, positiveSetting, Tally } from './limits'

describe('giới hạn tài nguyên máy chủ', () => {
  it('đếm lượt trong cửa sổ cố định, báo thời gian chờ và xóa được từng khóa', () => {
    const limiter = new AttemptLimiter(3, 1000)
    for (let i = 0; i < 3; i++) {
      expect(limiter.retryAfter('a', 100)).toBe(0)
      limiter.hit('a', 100)
    }
    expect(limiter.retryAfter('a', 400)).toBe(700)
    expect(limiter.retryAfter('b', 400)).toBe(0)
    expect(limiter.retryAfter('a', 1100)).toBe(0)
    limiter.hit('a', 1100)
    expect(limiter.retryAfter('a', 1100)).toBe(0)
    limiter.hit('a', 1100); limiter.hit('a', 1100)
    expect(limiter.retryAfter('a', 1100)).toBe(1000)
    limiter.clear('a')
    expect(limiter.retryAfter('a', 1100)).toBe(0)
  })

  it('không phình bộ nhớ khi bị dội khóa lạ', () => {
    const limiter = new AttemptLimiter(1, 60_000)
    for (let i = 0; i < 25_000; i++) limiter.hit(`k${i}`, 0)
    expect((limiter as unknown as { entries: Map<string, unknown> }).entries.size).toBeLessThanOrEqual(10_000)
  })

  it('cổng chạy tối đa N việc, xếp hàng theo thứ tự và từ chối khi hàng đầy', async () => {
    const gate = new Gate(2, 2)
    let running = 0
    let peak = 0
    const order: number[] = []
    const releases: (() => void)[] = []
    const task = (id: number) => gate.run(async () => {
      running++
      peak = Math.max(peak, running)
      await new Promise<void>((resolve) => releases.push(resolve))
      order.push(id)
      running--
      return id
    })
    const work = [task(1), task(2), task(3), task(4)]
    await expect(task(5)).rejects.toBeInstanceOf(GateFullError)
    while (order.length < 4) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      releases.shift()?.()
    }
    expect(await Promise.all(work)).toEqual([1, 2, 3, 4])
    expect(peak).toBe(2)
    expect(order).toEqual([1, 2, 3, 4])
    expect(await gate.run(async () => 'free')).toBe('free')
  })

  it('cổng nhả chỗ cả khi việc bị lỗi', async () => {
    const gate = new Gate(1, 1)
    await expect(gate.run(async () => { throw new Error('x') })).rejects.toThrow('x')
    expect(await gate.run(async () => 7)).toBe(7)
  })

  it('kiểm đếm kết nối sống và đọc cấu hình số nguyên dương', () => {
    const tally = new Tally()
    tally.add('ip'); tally.add('ip')
    expect(tally.count('ip')).toBe(2)
    tally.remove('ip'); tally.remove('ip'); tally.remove('ip')
    expect(tally.count('ip')).toBe(0)
    expect(positiveSetting('X', 5, { X: '12' })).toBe(12)
    for (const value of ['0', '-3', '2.5', 'abc', undefined]) expect(positiveSetting('X', 5, { X: value })).toBe(5)
  })
})
