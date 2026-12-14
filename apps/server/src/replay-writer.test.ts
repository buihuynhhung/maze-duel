import { describe, expect, it } from 'vitest'
import { advanceRound, createRound, createTactics, defaultFormats, directionNames, generateTacticalMaze, startRound } from '@maze-duel/core'
import type { Round } from '@maze-duel/core'
import { openDatabase } from './database'
import { broadcastFrame, ReplayRecorder } from './replays'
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
})
