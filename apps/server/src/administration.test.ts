import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { defaultFormats, neighbor, reconnectMs, replayAlgorithm, tickMs, walkable } from '@maze-duel/core'
import type { Account, AdminAction, Broadcast, RoundResult, WatchUpdate } from '@maze-duel/core'
import { Administration } from './administration'
import { databaseVersion, migrate, openDatabase } from './database'
import { copyDatabase } from './database-files'
import { AccountStore } from './accounts'
import { SpectatorBuffer } from './replays'
import { Room } from './room'
import { operationDefaults, TournamentStore } from './tournament-store'

const base = 1_900_000_000_000
const admin: Account = { id: 'admin', name: 'Ban tổ chức', email: 'admin@maze.test', role: 'organizer' }
const command = <T extends AdminAction>(action: T) => ({ ...action, requestId: randomUUID(), reason: 'Kiểm tra quyết định điều hành' })
const result = { winner: 'blue', reason: 'exit' } as const

function fixture(count = 2, db = openDatabase(':memory:')) {
  const store = new TournamentStore(db)
  db.prepare("INSERT INTO users VALUES (?,?,?,'test','organizer')").run(admin.id, admin.email, admin.name)
  const id = store.create({ title: 'Cúp kiểm thử', difficulty: 'easy', mode: 'fog', maxDraws: 1,
    formats: { ...defaultFormats, semi: 1, final: 1, bronze: 1 } }, base)
  const players: Account[] = []
  for (let i = 0; i < count; i++) {
    const user: Account = { id: 'p' + i, name: i === 0 ? '=2+2' : 'Người chơi ' + (i + 1),
      role: 'player', email: `p${i}@maze.test` }
    db.prepare("INSERT INTO users VALUES (?,?,?,'test','player')").run(user.id, user.email, user.name)
    store.register(id, user.id)
    store.decide(id, user.id, 'approved', i + 1)
    players.push(user)
  }
  store.changeSettings(id, { ...store.settings(id), operations: { ...operationDefaults, roundSeconds: 10 } }, admin, 'Thiết lập kiểm thử', base)
  store.draw(id)
  const rooms = new Map<string, Room>()
  const removed: string[] = []
  const service = new Administration(store, rooms, () => undefined, (id) => { rooms.delete(id); removed.push(id) })
  const first = store.detail(id, null, base).matches.find((match) => match.status === 'ready')!
  return { db, store, id, service, first, rooms, players, removed }
}

describe('điều hành và lịch sử', () => {
  it('sao lưu SQLite đang mở WAL và phục hồi kết quả, audit, replay với phiên cũ đã bị thu hồi', () => {
    const dir = mkdtempSync(join(tmpdir(), 'maze-duel-backup-'))
    const live = join(dir, 'live.sqlite')
    const snapshot = join(dir, 'backup.sqlite')
    const restored = join(dir, 'restored.sqlite')
    const db = openDatabase(live)
    try {
      const { store, id, first } = fixture(2, db)
      const accounts = new AccountStore(db)
      const token = accounts.startSession(admin.id)
      const matchId = first.matchId
      const info = store.room(matchId, first.blue!.id, base)
      const room = new Room(matchId, info.difficulty, info.mode, info)
      room.joinOfficial(first.blue!.id, 'blue', base)
      room.joinOfficial(first.orange!.id, 'orange', base)
      room.updateSeries(store.begin(matchId, first.blue!.id, base))
      room.setReady('blue', true, base)
      room.setReady('orange', true, base)
      room.advance(base + 3000)
      store.recordRound(matchId, 1, result, base + 3100, room.archive('finished', base + 3100))
      const replay = store.replayList(matchId)[0]
      expect(replay).toBeDefined()
      expect(existsSync(live + '-wal')).toBe(true)
      copyDatabase(live, snapshot)
      accounts.endSession(token)
      store.create({ title: 'Giải sau khi sao lưu', formats: defaultFormats, maxDraws: 1, difficulty: 'easy', mode: 'fog' }, base + 4000)
      copyDatabase(snapshot, restored, true)
      expect(() => copyDatabase(snapshot, live, true)).toThrow('đã tồn tại')
      const foreign = join(dir, 'foreign.sqlite')
      const unrelated = new DatabaseSync(foreign)
      unrelated.exec('CREATE TABLE notes(body TEXT); PRAGMA user_version=2')
      unrelated.close()
      const invalid = join(dir, 'invalid.sqlite')
      expect(() => copyDatabase(foreign, invalid, true)).toThrow('schema Maze Duel')
      expect(existsSync(invalid)).toBe(false)
      const copy = openDatabase(restored)
      try {
        const restoredStore = new TournamentStore(copy)
        expect(restoredStore.list()).toHaveLength(1)
        expect(restoredStore.detail(id, null, base).awards[0]?.player.id).toBe(first.blue!.id)
        expect(restoredStore.auditPage(id, null)).toEqual(store.auditPage(id, null))
        expect(restoredStore.replay(replay.id)).toEqual(store.replay(replay.id))
        expect(new AccountStore(copy).account(token)).toBeNull()
        expect(store.list()).toHaveLength(2)
      } finally { copy.close() }
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }, 20_000)

  it('nâng schema v1 lên bản mới nhất và giữ dữ liệu giải', () => {
    const db = new DatabaseSync(':memory:')
    try {
      db.exec(readFileSync(new URL('../migrations/001_tournaments.sql', import.meta.url), 'utf8'))
      db.exec('PRAGMA user_version=1; PRAGMA foreign_keys=ON')
      db.prepare("INSERT INTO users VALUES ('old','old@maze.test','Cũ','hash','player')").run()
      db.prepare("INSERT INTO tournaments VALUES ('event','Giải cũ','easy','full',?,3,1,'open')").run(JSON.stringify(defaultFormats))
      db.prepare("INSERT INTO registrations VALUES ('event','old','approved',1)").run()
      db.prepare(`INSERT INTO matches (id,tournament_id,stage,round,number,best_of,blue_id,orange_id,status,draws,games)
        VALUES ('held','event','final',0,0,1,'old',NULL,'review',3,3)`).run()
      migrate(db)
      migrate(db)
      const store = new TournamentStore(db)
      expect(store.settings('event').operations.spectatorDelay).toBe(30)
      expect(store.detail('event', { id: 'old', role: 'player' }, base).registration).toBe('approved')
      expect(store.series('held')).toMatchObject({ status: 'review', review: 'draws' })
      expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(databaseVersion)
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    } finally { db.close() }
  })

  it('mở thêm ván phụ, chốt người thắng, hủy kết quả và ghi lý do theo người thực hiện', () => {
    const app = fixture()
    try {
      const id = app.first.matchId
      const { service, store } = app
      store.begin(id, app.players[0].id, base)
      expect(store.recordRound(id, 1, { winner: null, reason: 'tie' }, base + 1000).status).toBe('review')
      const extend = command({ kind: 'extend' })
      service.control(id, admin, extend, base + 2000)
      service.control(id, admin, extend, base + 2100)
      const event = () => store.detail(app.id, null, base)
      expect(event().matches[0]).toMatchObject({ status: 'active', draws: 1, nextGameAt: base + 17000 })
      expect(store.recordRound(id, 2, { winner: null, reason: 'tie' }, base + 25000).status).toBe('review')
      service.control(id, admin, command({ kind: 'award', winner: 'orange', ground: 'draw' }), base + 26000)
      expect(event().awards[0]?.player.id).toBe(app.players[1].id)
      expect(event().matches[0].score).toEqual({ blue: 0, orange: 0 })
      service.control(id, admin, command({ kind: 'void', gameNumber: 2 }), base + 27000)
      expect(event().matches[0]).toMatchObject({ status: 'review', draws: 2, winner: null })
      expect(event().awards).toEqual([])
      service.control(id, admin, command({ kind: 'void', gameNumber: 2 }), base + 28000)
      expect(event().matches[0]).toMatchObject({ status: 'active', draws: 1, games: 1 })
      const logs = store.auditPage(app.id, null)
      const extensions = logs.filter((entry) => entry.action === 'extend')
      expect(extensions).toHaveLength(1)
      expect(extensions[0]).toMatchObject({ actor: { name: admin.name }, reason: extend.reason, at: base + 2000,
        before: { match: { status: 'review' } }, after: { match: { status: 'active' } } })
      expect(store.auditPage(app.id, extensions[0].id).every((entry) => entry.id < extensions[0].id)).toBe(true)
    } finally { app.db.close() }
  })

  it('chuyển trận sang chờ xử lý khi hết hạn kết nối lại và chỉ ban tổ chức được cho đấu lại hoặc xử thắng', () => {
    const app = fixture()
    try {
      const match = app.first.matchId
      const [blue, orange] = app.players
      const info = app.store.room(match, blue.id, base)
      const room = new Room(match, info.difficulty, info.mode, info)
      app.rooms.set(match, room)
      room.joinOfficial(blue.id, 'blue', base)
      room.joinOfficial(orange.id, 'orange', base)
      room.updateSeries(app.store.begin(match, blue.id, base))
      room.setReady('blue', true, base)
      room.setReady('orange', true, base)
      for (let i = 1; i <= 60; i++) room.advance(base + i * tickMs)
      expect(room.phase).toBe('PLAYING')
      const lost = base + 3000
      const deadline = lost + reconnectMs
      room.disconnect('orange', lost)
      room.advance(deadline - 1)
      expect(room.pendingReview).toBeNull()
      room.advance(deadline)
      expect(room.phase).toBe('CANCELLED')
      expect(room.pendingReview).toEqual({ number: 1, absent: ['orange'] })
      // The absent player may come back, but neither side can start a fresh game on its own.
      room.joinOfficial(orange.id, 'orange-again', deadline + 10)
      expect(room.canReady(deadline + 10)).toBe(false)
      expect(() => app.service.control(match, admin, command({ kind: 'restart' }), deadline + 20)).toThrow('đang ghi')

      // What the server loop stores for the room.
      const review = room.pendingReview!
      const flagged = app.store.flagDisconnect(match, review.number, review.absent, deadline + 50, room.archive('aborted', deadline + 50))
      room.updateSeries(flagged)
      room.clearReview()
      room.clearRecording()
      expect(flagged).toMatchObject({ status: 'review', review: 'disconnect', games: 0, score: { blue: 0, orange: 0 } })
      expect(app.store.flagDisconnect(match, 1, ['orange'], deadline + 60)).toEqual(flagged)
      expect(room.setReady('blue', true, deadline + 70)).toBe(false)
      expect(app.store.replayList(match)[0]).toMatchObject({ status: 'aborted', roundNumber: 1 })
      expect(app.store.auditPage(app.id, null)[0]).toMatchObject({
        action: 'reconnect-timeout', actor: null, matchId: match, after: { game: { number: 1, absent: ['orange'] } },
      })
      expect(() => app.service.control(match, admin, command({ kind: 'extend' }), deadline + 80)).toThrow('ván phụ')
      expect(() => app.service.control(match, admin, command({ kind: 'award', winner: 'blue', ground: 'draw' }), deadline + 90))
        .toThrow('giới hạn hòa')

      // Restarting works even after the empty room was dropped from memory.
      app.rooms.delete(match)
      app.service.control(match, admin, command({ kind: 'restart' }), deadline + 100)
      expect(app.store.series(match)).toMatchObject({ status: 'active', review: null, games: 0, nextGameAt: null })
      const again = new Room(match, info.difficulty, info.mode, app.store.room(match, blue.id, deadline + 200))
      again.joinOfficial(blue.id, 'b2', deadline + 200)
      again.joinOfficial(orange.id, 'o2', deadline + 200)
      expect(again.setReady('blue', true, deadline + 200)).toBe(true)

      // A second timeout can be settled by awarding the match.
      app.store.flagDisconnect(match, 1, ['blue'], deadline + 300)
      app.service.control(match, admin, command({ kind: 'award', winner: 'orange', ground: 'absence' }), deadline + 400)
      expect(app.store.series(match)).toMatchObject({ status: 'complete', winner: 'orange', review: null })
    } finally { app.db.close() }
  })

  it('rút cả ghế chung kết và tranh ba khi hủy bán kết chưa có trận nhận suất chạy', () => {
    const app = fixture(4)
    try {
      for (const match of app.store.detail(app.id, null, base).matches.filter((match) => match.stage === 'semi')) {
        app.store.begin(match.matchId, match.blue!.id, base)
        app.store.recordRound(match.matchId, 1, result, base + 1000)
      }
      const before = app.store.detail(app.id, null, base).matches
      app.service.control(app.first.matchId, admin, command({ kind: 'void', gameNumber: 1 }), base + 2000)
      const after = app.store.detail(app.id, null, base).matches
      for (const match of after.filter((match) => match.stage === 'final' || match.stage === 'bronze')) {
        expect(match).toMatchObject({ blue: null, status: 'pending' })
        expect(app.removed).toContain(match.matchId)
      }
      app.store.begin(app.first.matchId, app.first.blue!.id, base + 3000)
      app.store.recordRound(app.first.matchId, 1, result, base + 4000)
      const final = before.find((match) => match.stage === 'final')!
      app.store.begin(final.matchId, final.blue!.id, base + 5000)
      expect(() => app.service.control(app.first.matchId, admin, command({ kind: 'void', gameNumber: 1 }), base + 6000)).toThrow('đã bắt đầu')
      expect(app.store.detail(app.id, null, base).matches).toEqual(expect.arrayContaining([
        expect.objectContaining({ matchId: app.first.matchId, status: 'complete', games: 1 }),
      ]))
    } finally { app.db.close() }
  })

  it('tạm dừng, tiếp tục, lưu dữ liệu đầu vào và phát lại một ván đã hủy', () => {
    const app = fixture()
    try {
      const match = app.first.matchId
      const info = app.store.room(match, app.players[0].id, base)
      const room = new Room(match, info.difficulty, info.mode, info)
      app.rooms.set(match, room)
      room.joinOfficial(app.players[0].id, 'blue', base)
      room.joinOfficial(app.players[1].id, 'orange', base)
      room.updateSeries(app.store.begin(match, app.players[0].id, base))
      room.setReady('blue', true, base)
      room.setReady('orange', true, base)
      for (let i = 1; i <= 60; i++) room.advance(base + i * tickMs)
      const now = base + 3000
      const board = room.broadcast(now)!
      const direction = (['up', 'right'] as const).find((value) => walkable(board.layout, neighbor(board.layout.starts.blue, value)))!
      room.input('blue', { direction, seq: 1, roundNumber: 1 }, now)
      room.advance(now + tickMs)
      app.service.control(match, admin, command({ kind: 'pause' }), now + 100)
      expect(room.phase).toBe('PAUSED')
      const paused = room.operationState().tick
      room.disconnect('orange', now + 150)
      room.advance(now + reconnectMs + 1000)
      expect(room.operationState().tick).toBe(paused)
      const rejected = command({ kind: 'resume' })
      expect(() => app.service.control(match, admin, rejected, now + 400)).toThrow('cả hai người')
      room.joinOfficial(app.players[1].id, 'orange2', now + 450)
      app.service.control(match, admin, rejected, now + 500)
      expect(room.phase).toBe('RECONNECTING')
      room.advance(now + 3500)
      expect(room.phase).toBe('PLAYING')
      app.service.control(match, admin, command({ kind: 'restart' }), now + 4000)
      expect(room.phase).toBe('READY')
      const replay = app.store.replayList(match)[0]
      expect(replay).toMatchObject({ status: 'aborted', roundNumber: 1 })
      expect(app.store.replay(replay.id).layout).not.toHaveProperty('seed')
      expect(app.store.replayTrace(replay.id)).toMatchObject({
        algorithm: replayAlgorithm, seed: expect.any(Number), inputs: [{ tick: 1, directions: { blue: direction }, actions: {} }],
      })
    } finally { app.db.close() }
  })

  it('lọc khán giả theo ngưỡng thời gian và không cấp dữ liệu khi tắt hoặc cho ghế đang đấu', () => {
    const app = fixture()
    try {
      const id = app.first.matchId
      expect(() => app.service.watch(id, app.players[0], base)).toThrow('được xếp trận')
      const fixture = { roundNumber: 1, frame: { at: base } } as Broadcast
      const feed = new SpectatorBuffer()
      feed.capture(id, base, () => fixture)
      expect(feed.delayed(id, base + 29_999, 30)).toBeNull()
      expect(feed.delayed(id, base + 30_000, 30)).toBe(fixture)
      feed.capture(id, base + 32_000, () => ({ ...fixture, frame: { ...fixture.frame, at: base + 32_000 } }))
      expect(feed.delayed(id, base + 45_000, 30)).toBe(fixture)
      const settings = app.store.settings(app.id)
      app.service.settings(app.id, { ...settings, operations: { ...settings.operations, spectatorEnabled: false } },
        admin, 'Tắt máy chiếu', base + 33_000)
      expect(() => app.service.watch(id, admin, base + 40_000)).toThrow('đã tắt')
    } finally { app.db.close() }
  })

  it('đẩy khung hình đủ độ trễ tới khán giả, mỗi khung một lần, và đóng khi giải tắt chế độ xem', () => {
    const app = fixture()
    try {
      const settings = app.store.settings(app.id)
      app.store.changeSettings(app.id, { ...settings, operations: { ...settings.operations, spectatorEnabled: true, spectatorDelay: 5 } },
        admin, 'Mở khán giả', base)
      const match = app.first.matchId
      const info = app.store.room(match, app.players[0].id, base)
      const room = new Room(match, info.difficulty, info.mode, info)
      app.rooms.set(match, room)
      room.joinOfficial(app.players[0].id, 'blue', base)
      room.joinOfficial(app.players[1].id, 'orange', base)
      room.updateSeries(app.store.begin(match, app.players[0].id, base))
      room.setReady('blue', true, base)
      room.setReady('orange', true, base)
      room.advance(base + tickMs)

      const sent: WatchUpdate[] = []
      const closed: string[] = []
      let present = true
      app.service.audience = { has: () => present, send: (_, update) => { sent.push(update) }, close: (_, message) => { closed.push(message) } }
      expect(app.service.join(match, admin, base)).toEqual({ delay: 5, broadcast: null })
      for (const at of [base + 100, base + 400, base + 700]) app.service.capture(room, at, true)

      app.service.pump(base + 5_000)
      expect(sent).toHaveLength(0)
      app.service.pump(base + 5_100)
      expect(sent).toHaveLength(1)
      expect(sent[0]).toMatchObject({ matchId: match, broadcast: { roundNumber: 1, frame: { at: base + 100 } } })
      app.service.pump(base + 5_200)
      expect(sent).toHaveLength(1)
      app.service.pump(base + 5_450)
      expect(sent[1]).toEqual({ matchId: match, roundNumber: 1, frame: expect.objectContaining({ at: base + 400 }) })
      expect(sent[1]).not.toHaveProperty('broadcast')

      // A second viewer joining later gets the current frame in the reply, not a repeat push.
      expect(app.service.join(match, admin, base + 5_500).broadcast?.frame.at).toBe(base + 400)
      present = false
      app.service.pump(base + 5_800)
      expect(sent).toHaveLength(2)

      present = true
      app.service.join(match, admin, base + 5_900)
      const current = app.store.settings(app.id)
      app.service.settings(app.id, { ...current, operations: { ...current.operations, spectatorEnabled: false } }, admin, 'Tắt khán giả', base + 6_000)
      expect(closed).toEqual(['Giải đã tắt chế độ khán giả.'])
      app.service.pump(base + 9_000)
      expect(sent).toHaveLength(2)
    } finally { app.db.close() }
  })

  it('CSV chứa kết quả và giải thưởng, xử lý công thức từ tên hiển thị', () => {
    const app = fixture()
    try {
      app.service.control(app.first.matchId, admin, command({ kind: 'award', winner: 'blue', ground: 'absence' }), base)
      const csv = app.service.csv(app.id, base)
      expect(csv.charCodeAt(0)).toBe(0xfeff)
      expect(csv).toContain('"Trao giải"')
      expect(csv).toContain('"\'=2+2"')
      expect(csv).not.toContain('"=2+2"')
    } finally { app.db.close() }
  })
})
