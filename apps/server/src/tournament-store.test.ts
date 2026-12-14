import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { breakMs, defaultFormats, stages, winTarget } from '@maze-duel/core'
import type { BestOf, RoundResult, Side, TournamentSettings } from '@maze-duel/core'
import { openDatabase } from './database'
import { TournamentStore } from './tournament-store'

const now = 1_800_000_000_000
function config(bestOf: BestOf = 1, maxDraws = 3): TournamentSettings {
  return {
    title: 'Giải Maze Duel', difficulty: 'easy', mode: 'full', maxDraws,
    formats: Object.fromEntries(stages.map((stage) => [stage, bestOf])) as typeof defaultFormats,
  }
}
function signup(store: TournamentStore, id: string, count: number, seeds = false) {
  const insert = store.db.prepare("INSERT INTO users VALUES (?,?,?,'testing','player')")
  for (let i = 1; i <= count; i++) {
    const uid = `p${i}`
    insert.run(uid, `${uid}@maze.test`, `Người chơi ${i}`)
    store.register(id, uid)
    store.decide(id, uid, 'approved', seeds ? i : null)
  }
}

describe('loại trực tiếp, ghế được duyệt và kết quả', () => {
  it.each(Array.from({ length: 49 }, (_, i) => i + 2))('hoàn thành giải %i người, tự điền vòng sau và huy chương', (count) => {
    const db = openDatabase(':memory:')
    try {
      const store = new TournamentStore(db)
      const id = store.create(config(), now)
      signup(store, id, count, true)
      store.draw(id, false)
      let view = store.detail(id, null, now)
      const byes = view.matches.filter((match) => match.status === 'bye')
      expect(byes.length).toBe(2 ** Math.ceil(Math.log2(count)) - count)
      if (byes.length) {
        expect(byes.map((match) => match[match.winner!]?.id).sort()).toEqual(
          Array.from({ length: byes.length }, (_, i) => `p${i + 1}`).sort(),
        )
      }
      expect(view.matches.some((match) => match.stage === 'bronze')).toBe(count >= 4)
      const first = view.matches.find((match) => match.status === 'ready')!
      expect(() => store.room(first.matchId, 'unassigned', now)).toThrow('không được xếp')
      let contest = 0
      const semifinalLosers: string[] = []
      while (view.status !== 'complete' && contest <= count) {
        const match = view.matches.find((item) => item.status === 'ready')
        expect(match).toBeDefined()
        const { matchId, stage, blue, orange } = match!
        expect(blue?.id).not.toBe(orange?.id)
        if (stage === 'semi') semifinalLosers.push(orange!.id)
        if (stage === 'bronze') expect([blue!.id, orange!.id].sort()).toEqual(semifinalLosers.sort())
        store.begin(matchId, blue!.id, now + contest)
        store.recordRound(matchId, 1, { winner: 'blue', reason: 'exit' }, now + contest)
        view = store.detail(id, null, now)
        if (stage === 'final' && count >= 4) expect(view.awards).toEqual([])
        contest++
      }
      expect(contest).toBe(count >= 4 ? count : count - 1)
      expect(view.status).toBe('complete')
      const final = view.matches.find((match) => match.stage === 'final')!
      expect(view.awards.map(({ rank }) => rank)).toEqual(count === 2 ? [1, 2] : [1, 2, 3])
      expect(view.awards.slice(0, 2).map(({ player }) => player.id)).toEqual([final.blue?.id, final.orange?.id])
      if (count === 3) expect(view.awards[2]?.player.id).toBe(semifinalLosers[0])
      if (count >= 4) expect(view.awards[2]?.player.id).toBe(view.matches.find((match) => match.stage === 'bronze')?.blue?.id)
      expect(new Set(view.awards.map(({ player }) => player.id)).size).toBe(view.awards.length)
    } finally { db.close() }
  })

  it.each([1, 3, 5] as const)('BO%i dùng số ván thắng, nghỉ sau mỗi ván và ghi kết quả idempotent', (bestOf) => {
    const db = openDatabase(':memory:')
    try {
      const store = new TournamentStore(db)
      const id = store.create(config(bestOf), now)
      signup(store, id, 2, true)
      store.draw(id, false)
      const match = store.detail(id, null, now).matches[0]
      store.schedule(match.matchId, now + 1000)
      expect(() => store.room(match.matchId, 'p1', now)).toThrow('Chưa đến giờ')
      let at = now + 1000
      store.begin(match.matchId, 'p1', at)
      expect(() => store.schedule(match.matchId, null)).toThrow('trước khi trận bắt đầu')
      const drawn = store.recordRound(match.matchId, 1, { winner: null, reason: 'tie' }, at)
      expect(drawn).toMatchObject({ games: 1, draws: 1, score: { blue: 0, orange: 0 }, nextGameAt: at + breakMs })
      expect(() => store.begin(match.matchId, 'p1', at)).toThrow('đang trong giờ nghỉ')
      const target = winTarget(bestOf)
      const winners = ([...Array<Side>(target - 1).fill('orange'), ...Array<Side>(target).fill('blue')])
      for (const [i, winner] of winners.entries()) {
        at += breakMs
        store.begin(match.matchId, 'p1', at)
        const decision: RoundResult = { winner, reason: 'exit' }
        const outcome = store.recordRound(match.matchId, i + 2, decision, at)
        expect(store.recordRound(match.matchId, i + 2, decision, at + 1)).toEqual(outcome)
        expect(() => store.recordRound(match.matchId, i + 2, { winner: 'orange', reason: 'keys' }, at)).toThrow('dữ liệu khác')
        expect(outcome.status).toBe(i === winners.length - 1 ? 'complete' : 'active')
      }
      expect(store.detail(id, null, at).matches[0]).toMatchObject({ score: { blue: target, orange: target - 1 }, winner: 'blue', status: 'complete' })
    } finally { db.close() }
  })

  it('giữ hòa ngoài điểm ván và chờ xử lý khi vượt giới hạn hòa', () => {
    const db = openDatabase(':memory:')
    try {
      const store = new TournamentStore(db)
      const id = store.create(config(5, 1), now)
      signup(store, id, 2, true)
      store.draw(id)
      const match = store.detail(id, null, now).matches[0]
      store.begin(match.matchId, 'p1', now)
      const result = store.recordRound(match.matchId, 1, { winner: null, reason: 'same-tick' }, now)
      expect(result).toMatchObject({ status: 'review', score: { blue: 0, orange: 0 } })
      expect(store.detail(id, null, now).awards).toEqual([])
      expect(() => store.room(match.matchId, 'p1', now)).toThrow('chưa mở')
    } finally { db.close() }
  })

  it('lọc hồ sơ, chặn trùng hạt giống, quá 50 người và thay đổi duyệt sau bốc thăm', () => {
    const db = openDatabase(':memory:')
    try {
      const store = new TournamentStore(db)
      const id = store.create(config(), now)
      signup(store, id, 50, true)
      db.prepare("INSERT INTO users VALUES ('p51','p51@maze.test','Người mới','testing','player')").run()
      store.register(id, 'p51')
      expect(() => store.decide(id, 'p51', 'approved', null)).toThrow('đủ 50')
      expect(() => store.decide(id, 'p2', 'approved', 1)).toThrow('đã được sử dụng')
      expect(store.detail(id, { id: 'p51', role: 'player' }, now)).toMatchObject({ registration: 'pending', roster: [] })
      expect(store.detail(id, { id: 'organizer', role: 'organizer' }, now).roster).toHaveLength(51)
      store.draw(id)
      expect(() => store.decide(id, 'p1', 'rejected', null)).toThrow('đã khóa')
    } finally { db.close() }
  })

  it('mở lại SQLite WAL giữ điểm chính thức, thời gian nghỉ và ràng buộc dữ liệu', () => {
    const temp = mkdtempSync(join(tmpdir(), 'maze-duel-store-'))
    const path = join(temp, 'tournament.sqlite')
    let db = openDatabase(path)
    try {
      const store = new TournamentStore(db)
      expect(db.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal')
      const id = store.create(config(3), now)
      signup(store, id, 2, true)
      store.draw(id)
      const match = store.detail(id, null, now).matches[0]
      store.begin(match.matchId, 'p1', now)
      store.recordRound(match.matchId, 1, { winner: 'orange', reason: 'exit' }, now)
      db.close()
      db = openDatabase(path)
      const reopened = new TournamentStore(db).detail(id, null, now).matches[0]
      expect(reopened).toMatchObject({ games: 1, score: { blue: 0, orange: 1 }, nextGameAt: now + breakMs })
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    } finally {
      db.close()
      for (const file of [path, `${path}-wal`, `${path}-shm`]) if (existsSync(file)) unlinkSync(file)
      rmdirSync(temp)
    }
  })
})

describe('audit của ban tổ chức trước giờ thi đấu', () => {
  it('ghi duyệt hoặc từ chối đăng ký và xếp lịch, bỏ qua thao tác không đổi gì', () => {
    const db = openDatabase(':memory:')
    try {
      const store = new TournamentStore(db)
      const id = store.create(config(), now)
      store.db.prepare("INSERT INTO users VALUES ('admin','admin@maze.test','Ban tổ chức','testing','organizer')").run()
      store.db.prepare("INSERT INTO users VALUES ('p1','p1@maze.test','Mai','testing','player')").run()
      store.db.prepare("INSERT INTO users VALUES ('p2','p2@maze.test','An','testing','player')").run()
      store.register(id, 'p1')
      store.register(id, 'p2')
      store.decide(id, 'p1', 'approved', 1, 'admin', now + 1)
      store.decide(id, 'p1', 'approved', 1, 'admin', now + 2)
      store.decide(id, 'p2', 'rejected', 4, 'admin', now + 3)
      store.decide(id, 'p2', 'approved', null, 'admin', now + 4)
      store.draw(id, false, 'admin', now + 5)
      const match = store.detail(id, null, now).matches.find((entry) => entry.status === 'ready')!
      store.schedule(match.matchId, now + 60_000, 'admin', now + 6)
      store.schedule(match.matchId, now + 60_000, 'admin', now + 7)
      store.schedule(match.matchId, null, 'admin', now + 8)
      const logs = store.auditPage(id, null).reverse()
      expect(logs.map((log) => [log.action, log.at, log.reason])).toEqual([
        ['registration', now + 1, 'Duyệt đăng ký của Mai'],
        ['registration', now + 3, 'Từ chối đăng ký của An'],
        ['registration', now + 4, 'Duyệt đăng ký của An'],
        ['draw', now + 5, 'Bốc thăm và phân suất miễn đấu'],
        ['schedule', now + 6, 'Đặt giờ thi đấu'],
        ['schedule', now + 8, 'Bỏ giờ thi đấu'],
      ])
      expect(logs[0]).toMatchObject({ actor: { name: 'Ban tổ chức' }, before: { userId: 'p1', status: 'pending', seed: null },
        after: { userId: 'p1', status: 'approved', seed: 1 } })
      expect(logs[1].after).toEqual({ userId: 'p2', status: 'rejected', seed: null })
      expect(logs[4]).toMatchObject({ matchId: match.matchId, before: { scheduledAt: null }, after: { scheduledAt: now + 60_000 } })
    } finally { db.close() }
  })
})

describe('giải chưa bốc thăm', () => {
  it('cho người chơi rút đăng ký, ban tổ chức sửa thể thức và xóa giải; khóa cả ba sau bốc thăm', () => {
    const db = openDatabase(':memory:')
    try {
      const store = new TournamentStore(db)
      db.prepare("INSERT INTO users VALUES ('admin','admin@maze.test','Ban tổ chức','testing','organizer')").run()
      const admin = { id: 'admin' }
      const id = store.create(config(), now)
      signup(store, id, 3)
      store.withdraw(id, 'p3', now + 1)
      expect(store.detail(id, null, now).registered).toBe(2)
      expect(() => store.withdraw(id, 'p3', now + 2)).toThrow('chưa đăng ký')
      store.register(id, 'p3')
      expect(store.detail(id, { id: 'admin', role: 'organizer' }, now).roster.find((player) => player.id === 'p3')?.status).toBe('pending')

      const next = { ...config(3, 5), title: 'Giải đã sửa', difficulty: 'hard' as const, mode: 'fog' as const }
      store.edit(id, next, admin, now + 3)
      store.edit(id, next, admin, now + 4)
      expect(store.detail(id, null, now)).toMatchObject(next)
      const log = store.auditPage(id, null)
      expect(log.map((entry) => entry.action)).toEqual(['edit', 'withdrawal'])
      expect(log[0]).toMatchObject({ before: { title: 'Giải Maze Duel', maxDraws: 3 }, after: next, actor: { id: 'admin' } })
      expect(log[1]).toMatchObject({ actor: { id: 'p3' }, before: { userId: 'p3', status: 'approved' }, after: null })

      store.draw(id, false)
      expect(() => store.withdraw(id, 'p1', now + 5)).toThrow()
      expect(() => store.edit(id, config(), admin, now + 5)).toThrow('đã bốc thăm')
      expect(() => store.remove(id)).toThrow('chưa bốc thăm')

      const spare = store.create(config(), now)
      signup2(store, spare)
      store.edit(spare, { ...config(), title: 'Giải sẽ xóa' }, admin, now + 6)
      store.remove(spare)
      expect(store.list().map((event) => event.id)).toEqual([id])
      expect(db.prepare('SELECT count(*) AS n FROM registrations WHERE tournament_id=?').get(spare)).toEqual({ n: 0 })
      expect(db.prepare('SELECT count(*) AS n FROM audit_log WHERE tournament_id=?').get(spare)).toEqual({ n: 0 })
    } finally { db.close() }
  })
})

function signup2(store: TournamentStore, id: string) {
  for (const uid of ['p1', 'p2']) store.register(id, uid)
}
