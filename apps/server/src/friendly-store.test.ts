import { describe, expect, it } from 'vitest'
import { openDatabase } from './database'
import { FriendlyStore } from './friendly-store'
import type { FriendlyGame } from './friendly-store'

const game = (blue: string | null, orange: string | null, winner: 'blue' | 'orange' | null, number = 1): FriendlyGame => ({
  code: 'MZ3A7D', number, difficulty: 'easy', mode: 'full', result: { winner, reason: winner ? 'exit' : 'tie' },
  seats: { blue: { name: blue ?? 'Khách xanh', accountId: blue }, orange: { name: orange ?? 'Khách cam', accountId: orange } },
})

describe('lịch sử và bảng xếp hạng giao hữu', () => {
  it('chỉ xếp hạng ván giữa hai tài khoản khác nhau và ghi lịch sử theo góc nhìn từng người', () => {
    const db = openDatabase(':memory:')
    try {
      for (const id of ['mai', 'an', 'binh']) db.prepare("INSERT INTO users VALUES (?,?,?,'x','player')").run(id, `${id}@maze.test`, id.toUpperCase())
      const store = new FriendlyStore(db)
      store.record(game('mai', 'an', 'blue'), 1)
      store.record(game('an', 'mai', 'blue'), 2)
      store.record(game('mai', 'binh', 'blue'), 3)
      store.record(game('mai', 'an', null), 4)
      // These do not count: a guest opponent and an account playing itself.
      store.record(game('binh', null, 'blue'), 5)
      store.record(game('binh', 'binh', 'blue'), 6)
      expect(store.leaderboard()).toEqual([
        { id: 'mai', name: 'MAI', wins: 2, draws: 1, losses: 1 },
        { id: 'an', name: 'AN', wins: 1, draws: 1, losses: 1 },
        { id: 'binh', name: 'BINH', wins: 0, draws: 0, losses: 1 },
      ])
      expect(store.history('an')).toEqual([
        { at: 4, difficulty: 'easy', mode: 'full', side: 'orange', opponent: 'mai', outcome: 'draw', reason: 'tie' },
        { at: 2, difficulty: 'easy', mode: 'full', side: 'blue', opponent: 'mai', outcome: 'win', reason: 'exit' },
        { at: 1, difficulty: 'easy', mode: 'full', side: 'orange', opponent: 'mai', outcome: 'loss', reason: 'exit' },
      ])
      expect(store.history('binh').map((entry) => entry.opponent)).toEqual(['binh', 'Khách cam', 'mai'])
    } finally { db.close() }
  })
})
