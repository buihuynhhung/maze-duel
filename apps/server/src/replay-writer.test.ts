import { describe, expect, it } from 'vitest'
import { gzipSync } from 'node:zlib'
import { advanceRound, createRound, createTactics, defaultFormats, directionNames, generateTacticalMaze, startRound, tickMs } from '@maze-duel/core'
import type { BroadcastFrame, Round, RoomPhase, TacticalAction } from '@maze-duel/core'
import { openDatabase } from './database'
import { broadcastFrame, rebuildFrames, ReplayMismatch, ReplayRecorder } from './replays'
import { ReplayWriter } from './replay-writer'
import { TournamentStore } from './tournament-store'

const base = 1_900_000_000_000

function tournament() {
  const db = openDatabase(':memory:')
  const store = new TournamentStore(db)
  const id = store.create({ title: 'Cúp replay', difficulty: 'easy', mode: 'full', maxDraws: 3, formats: { ...defaultFormats, final: 1 } }, base)
  for (const user of ['a', 'b']) {
    db.prepare("INSERT INTO users VALUES (?,?,?,'test','player')").run(user, `${user}@maze.test`, user)
    store.register(id, user)
    store.decide(id, user, 'approved', null)
  }
  store.draw(id, false)
  const match = store.detail(id, null, base).matches[0]
  store.begin(match.matchId, 'a', base)
  return { db, store, matchId: match.matchId }
}

/** Plays a short scripted game and returns the recorder plus every round state it saw. */
function recorded(matchId: string, roundNumber = 1) {
  const { maze, layout } = generateTacticalMaze('easy', 77)
  let round: Round = startRound(createRound(maze, true, 180, createTactics(layout)))
  const recorder = new ReplayRecorder(matchId, roundNumber, base, { blue: 'a', orange: 'b' }, round)
  const frames = [broadcastFrame(round, 'COUNTDOWN', base)]
  recorder.capture(round, 'COUNTDOWN', base)
  for (let i = 1; i <= 120; i++) {
    const directions = { blue: directionNames[(i >> 3) % 4], orange: directionNames[(i >> 2) % 4] }
    recorder.input(round.tick + 1, directions, {})
    round = advanceRound(round, directions)
    const phase = round.phase === 'PLAYING' ? 'PLAYING' : 'COUNTDOWN'
    const at = base + i * 50
    const before = frames.at(-1)!
    if (before.phase !== phase || at - before.at >= 100) frames.push(broadcastFrame(round, phase, at))
    recorder.capture(round, phase, at)
  }
  return { recorder, frames }
}

describe('ghi bản phát lại ngoài vòng mô phỏng', () => {
  it('lưu bất đồng bộ cùng nội dung với cách ghi đồng bộ', async () => {
    const { db, store, matchId } = tournament()
    try {
      store.recordRound(matchId, 1, { winner: 'blue', reason: 'exit' }, base + 7000)
      const { recorder, frames } = recorded(matchId)
      const archive = recorder.archive('finished', base + 7000)
      const writer = new ReplayWriter(store)
      writer.enqueue(archive)
      expect(writer.pending).toBe(1)
      await writer.flush()
      expect(writer.pending).toBe(0)
      const stored = store.replay(archive.view.id)
      expect(stored).toEqual({ ...archive.view, frames })
      expect(store.replayTrace(archive.view.id)).toMatchObject({ seed: archive.trace.seed, inputs: archive.trace.inputs })
    } finally { db.close() }
  })

  it('ghi trạng thái đã hủy nếu kết quả ván bị hủy trước khi replay kịp vào SQLite', async () => {
    const { db, store, matchId } = tournament()
    try {
      const archive = recorded(matchId).recorder.archive('finished', base + 7000)
      const writer = new ReplayWriter(store)
      writer.enqueue(archive)
      await writer.flush()
      expect(store.replayList(matchId)[0]).toMatchObject({ id: archive.view.id, status: 'voided' })
    } finally { db.close() }
  })

  it('thử lại khi SQLite lỗi tạm thời và không chặn các replay sau khi một replay hỏng hẳn', async () => {
    const { db, store, matchId } = tournament()
    try {
      const logs: string[] = []
      let failures = 2
      const flaky = {
        insertReplay(...input: Parameters<TournamentStore['insertReplay']>) {
          if (input[0].roundNumber === 1 && failures-- > 0) throw new Error('database is locked')
          if (input[0].roundNumber === 2) throw new Error('disk I/O error')
          store.insertReplay(...input)
        },
      }
      const writer = new ReplayWriter(flaky, (message) => logs.push(message), 1)
      const first = recorded(matchId, 1).recorder.archive('aborted', base + 7000)
      const broken = recorded(matchId, 2).recorder.archive('aborted', base + 8000)
      const third = recorded(matchId, 3).recorder.archive('aborted', base + 9000)
      for (const archive of [first, broken, third]) writer.enqueue(archive)
      await writer.flush()
      expect(store.replayList(matchId).map((entry) => entry.id).sort()).toEqual([first.view.id, third.view.id].sort())
      expect(logs).toEqual([expect.stringContaining(broken.view.id)])
    } finally { db.close() }
  })

  it('dựng lại đúng từng tick qua vật phẩm, ngắt kết nối giữa ván và phát hiện bản ghi sai', () => {
    for (const seed of [3, 41, 977]) {
      const { maze, layout } = generateTacticalMaze('normal', seed)
      // Even rounds swap the starting corners, as rooms do.
      const board = { ...maze, starts: { blue: maze.starts.orange, orange: maze.starts.blue }, keys: { blue: maze.keys.orange, orange: maze.keys.blue } }
      let round: Round = startRound(createRound(board, true, 60, createTactics(layout)))
      const recorder = new ReplayRecorder('m', 2, base, { blue: 'a', orange: 'b' }, round)
      const seen = new Map<number, BroadcastFrame>()
      let at = base
      let state = seed
      const random = () => (state = (Math.imul(state, 1103515245) + 12345) >>> 0) / 2 ** 32
      const capture = (phase: RoomPhase) => {
        recorder.capture(round, phase, at)
        if (phase === 'PLAYING') seen.set(round.tick, broadcastFrame(round, phase, at))
      }
      capture('COUNTDOWN')
      let dropped = false
      for (let step = 1; round.phase !== 'ROUND_END' && step < 5000; step++) {
        at += tickMs
        if (round.phase === 'PLAYING' && round.tick === 300 && !dropped) {
          dropped = true
          // A player drops for four seconds: the room holds the game still, then plays on.
          capture('RECONNECTING')
          at += 4000
          capture('PLAYING')
          continue
        }
        const directions = random() < 0.85 ? { blue: directionNames[Math.floor(random() * 4)], orange: directionNames[Math.floor(random() * 4)] } : {}
        const actions: Partial<Record<'blue' | 'orange', TacticalAction>> = random() < 0.05 ? { blue: { kind: 'use', slot: random() < 0.5 ? 0 : 1 } } : {}
        if (round.phase === 'PLAYING') recorder.input(round.tick + 1, directions, actions)
        round = advanceRound(round, round.phase === 'PLAYING' ? directions : {}, round.phase === 'PLAYING' ? actions : {})
        capture(round.phase === 'ROUND_END' ? 'ROUND_END' : round.phase === 'PLAYING' ? 'PLAYING' : 'COUNTDOWN')
      }
      expect(round.phase).toBe('ROUND_END')
      const archive = recorder.archive('finished', at)
      const frames = rebuildFrames(archive.view.layout, archive.trace, at)
      const playing = frames.filter((frame) => frame.phase === 'PLAYING')
      expect(playing.length).toBeGreaterThan(round.tick / 3)
      for (const frame of playing) {
        const original = seen.get(frame.tick)!
        expect({ ...frame, at: 0 }).toEqual({ ...original, at: 0 })
      }
      // Times follow the recording, including the four-second hold.
      const held = frames.find((frame) => frame.phase === 'RECONNECTING')!
      expect(frames.find((frame) => frame.phase === 'PLAYING' && frame.tick > 300)!.at - held.at).toBeGreaterThanOrEqual(4000)
      expect(frames.at(-1)).toMatchObject({ phase: 'ROUND_END', result: round.result })
      expect(frames.every((frame, i) => i === 0 || frame.at >= frames[i - 1].at)).toBe(true)

      const tampered = { ...archive.trace, inputs: archive.trace.inputs.slice(0, -5) }
      if (tampered.inputs.length !== archive.trace.inputs.length) {
        expect(() => rebuildFrames(archive.view.layout, tampered, at)).toThrow(ReplayMismatch)
      }
      expect(() => rebuildFrames(archive.view.layout, { ...archive.trace, seed: archive.trace.seed + 1 }, at)).toThrow()
    }
  })

  it('vẫn đọc bản phát lại kiểu cũ có sẵn khung hình', () => {
    const { db, store, matchId } = tournament()
    try {
      const { recorder, frames } = recorded(matchId)
      const { view, trace } = recorder.archive('aborted', base + 7000)
      store.insertReplay(view, gzipSync(JSON.stringify({ ...view, frames })), gzipSync(JSON.stringify({ ...trace, final: undefined })))
      expect(store.replay(view.id).frames).toEqual(frames)
    } finally { db.close() }
  })
})

