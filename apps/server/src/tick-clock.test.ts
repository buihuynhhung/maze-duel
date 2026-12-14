import { describe, expect, it } from 'vitest'
import { dueTicks, maxCatchUpTicks } from './tick-clock'

describe('lịch nhịp mô phỏng', () => {
  it('chưa đến hạn thì không chạy nhịp nào', () => {
    expect(dueTicks(1049, 1050, 50)).toEqual({ ticks: [], nextTick: 1050, skipped: 0 })
  })

  it('chạy đủ các nhịp trễ ít và giữ nguyên pha 50 ms', () => {
    expect(dueTicks(1150, 1050, 50)).toEqual({ ticks: [1050, 1100, 1150], nextTick: 1200, skipped: 0 })
  })

  it('sau khi máy chủ treo, chỉ chạy các nhịp gần nhất thay vì dồn hàng trăm nhịp', () => {
    const plan = dueTicks(1050 + 5000, 1050, 50)
    expect(plan.ticks).toHaveLength(maxCatchUpTicks)
    expect(plan.skipped).toBe(101 - maxCatchUpTicks)
    expect(plan.ticks.at(-1)).toBe(6050)
    expect(plan.ticks[0]).toBe(6050 - (maxCatchUpTicks - 1) * 50)
    expect(plan.nextTick).toBe(6100)
  })
})
