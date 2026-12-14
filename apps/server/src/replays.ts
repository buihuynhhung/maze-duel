import { randomUUID } from 'node:crypto'
import {
  advanceRound, countdownTicks, createRound, createTactics, defaultSeconds, maximumSpectatorDelay, projectRound, replayAlgorithm,
  samePoint, sides, sizes, startRound, tacticalDefaults, tacticalMazeFromSeed, tickMs,
} from '@maze-duel/core'
import type {
  Broadcast, BroadcastFrame, Difficulty, Inputs, Point, PublicMaze, ReplayStatus, ReplayView, RoomPhase, Round, Side,
  TacticalActions, TacticalConfig,
} from '@maze-duel/core'

export function broadcastFrame(round: Round, phase: RoomPhase, at: number): BroadcastFrame {
  const full = projectRound(round, 'blue', 'full', new Set())
  return {
    at, phase, roundPhase: round.phase, tick: round.tick, durationTicks: round.durationTicks,
    players: full.players, keyCounts: full.keyCounts, result: full.result,
    field: { ...full.field, exitOpen: full.keyCounts.blue === 3 || full.keyCounts.orange === 3 },
  }
}

export function publicLayout({ maze }: Round): Broadcast['layout'] {
  return { size: maze.size, cells: maze.cells, starts: maze.starts, keys: maze.keys, exit: maze.exit }
}

type FinalState = {
  tick: number
  phase: Round['phase']
  players: Record<Side, { position: Point; keys: number }>
  result: Round['result']
}

export type ReplayTrace = {
  algorithm: string
  seed: number
  size: number
  durationTicks: number
  config: TacticalConfig | null
  inputs: { tick: number; directions: Inputs; actions: TacticalActions }[]
  transitions: { at: number; phase: RoomPhase; tick: number }[]
  /** The simulation at the end of the recording; replays are checked against it when rebuilt. Missing in older traces. */
  final?: FinalState
}

export type ReplayArchive = {
  view: Omit<ReplayView, 'frames' | 'status'> & { status: ReplayStatus }
  trace: ReplayTrace
}

const finalState = (round: Round): FinalState => ({
  tick: round.tick, phase: round.phase, result: round.result,
  players: {
    blue: { position: round.players.blue.position, keys: round.players.blue.keys },
    orange: { position: round.players.orange.position, keys: round.players.orange.keys },
  },
})

/**
 * Records what is needed to play a game again: the seed, the inputs applied at each tick and the
 * moments the room changed phase. Frames are not kept; `rebuildFrames` derives them when a replay is read.
 */
export class ReplayRecorder {
  private readonly id = randomUUID()
  private phase: RoomPhase | null = null
  private lastAt = 0
  private latest: Round
  private readonly inputs: ReplayTrace['inputs'] = []
  private readonly transitions: ReplayTrace['transitions'] = []
  private readonly layout: Broadcast['layout']
  private readonly seed: number
  private readonly durationTicks: number
  private readonly config: ReplayTrace['config']

  constructor(
    private readonly matchId: string, private readonly roundNumber: number, private readonly startedAt: number,
    private readonly names: Broadcast['names'], round: Round,
  ) {
    this.layout = publicLayout(round)
    this.seed = round.maze.seed
    this.durationTicks = round.durationTicks
    this.config = round.tactics?.config ?? null
    this.latest = round
  }

  input(tick: number, directions: Inputs, actions: TacticalActions) {
    if (directions.blue || directions.orange || actions.blue || actions.orange) {
      this.inputs.push({ tick, directions, actions })
    }
  }

  capture(round: Round, phase: RoomPhase, at: number, _force = false) {
    at = Math.max(at, this.lastAt)
    this.lastAt = at
    this.latest = round
    if (phase !== this.phase) {
      this.transitions.push({ at, phase, tick: round.tick })
      this.phase = phase
    }
  }

  archive(status: ReplayStatus, at: number): ReplayArchive {
    return {
      view: {
        id: this.id, matchId: this.matchId, roundNumber: this.roundNumber, startedAt: this.startedAt,
        duration: Math.max(0, at - this.startedAt), status, names: this.names, layout: this.layout,
      },
      trace: { algorithm: replayAlgorithm, seed: this.seed, size: this.layout.size, durationTicks: this.durationTicks,
        config: this.config, inputs: [...this.inputs], transitions: [...this.transitions], final: finalState(this.latest) },
    }
  }
}

/** The stored JSON documents of a replay: the playback view (without frames) and the technical trace. */
export function encodeReplay({ view, trace }: ReplayArchive) {
  return { payload: JSON.stringify(view), trace: JSON.stringify(trace) }
}

export class ReplayMismatch extends Error {}

const frameStep = 2

/**
 * Plays a recorded game again from its trace and returns the frames a spectator would have seen,
 * one every 100 ms of play. Wall-clock times come from the recorded phase changes; within a phase
 * they are spread evenly over the ticks. Throws ReplayMismatch when the board or the end state does not
 * match the recording, for example after a rule change under the same algorithm name.
 */
export function rebuildFrames(layout: PublicMaze, trace: ReplayTrace, endAt: number): BroadcastFrame[] {
  if (trace.algorithm !== replayAlgorithm) throw new ReplayMismatch(`Thuật toán ${trace.algorithm} không còn được hỗ trợ.`)
  const difficulty = (Object.keys(sizes) as Difficulty[]).find((key) => sizes[key] === trace.size)
  if (!difficulty) throw new ReplayMismatch('Kích thước bản đồ không hợp lệ.')
  const { maze, layout: tactical } = tacticalMazeFromSeed(difficulty, trace.seed)
  const swapped = samePoint(layout.starts.blue, maze.starts.orange) && !samePoint(layout.starts.blue, maze.starts.blue)
  const board = swapped ? {
    ...maze, starts: { blue: maze.starts.orange, orange: maze.starts.blue }, keys: { blue: maze.keys.orange, orange: maze.keys.blue },
  } : maze
  if (board.cells.join('') !== layout.cells.join('') || !samePoint(board.starts.blue, layout.starts.blue) ||
    !samePoint(board.exit, layout.exit)) throw new ReplayMismatch('Bản đồ dựng lại không khớp bản ghi.')

  let round: Round = {
    ...startRound(createRound(board, true, defaultSeconds, createTactics(tactical, trace.config ?? tacticalDefaults))),
    durationTicks: trace.durationTicks,
  }
  const inputs = new Map(trace.inputs.map((entry) => [entry.tick, entry]))
  const advance = () => {
    const entry = round.phase === 'PLAYING' ? inputs.get(round.tick + 1) : undefined
    round = advanceRound(round, entry?.directions, entry?.actions)
  }
  const frames: BroadcastFrame[] = []
  const transitions = trace.transitions
  for (let index = 0; index < transitions.length; index++) {
    const { at, phase, tick } = transitions[index]
    const next = transitions[index + 1]
    const until = next?.at ?? Math.max(at, endAt)
    if (phase === 'COUNTDOWN' && round.phase === 'COUNTDOWN') round = { ...round, tick }
    if (phase === 'PLAYING') while (round.phase === 'COUNTDOWN') advance()
    frames.push(broadcastFrame(round, phase, at))
    const moving = phase === 'PLAYING' || (phase === 'COUNTDOWN' && round.phase === 'COUNTDOWN')
    if (!moving) continue
    // Ticks to run in this phase: up to the next recorded change, or to where the recording stopped.
    const first = round.tick
    const last = next ? phase === 'PLAYING' || next.phase !== 'PLAYING' ? next.tick : countdownTicks
      : trace.final?.tick ?? (phase === 'PLAYING' ? round.durationTicks : countdownTicks)
    const span = Math.max(1, last - first)
    while (round.phase === phase && round.tick < last) {
      advance()
      if (round.phase !== phase) break
      if ((round.tick - first) % frameStep === 0) {
        const share = Math.min(1, (round.tick - first) / span)
        const time = next ? at + (until - at) * share : at + (round.tick - first) * tickMs
        frames.push(broadcastFrame(round, phase, Math.round(time)))
      }
    }
  }
  const final = trace.final
  if (final) {
    const actual = finalState(round)
    if (actual.tick !== final.tick || actual.phase !== final.phase || JSON.stringify(actual.result) !== JSON.stringify(final.result) ||
      sides.some((side) => actual.players[side].keys !== final.players[side].keys ||
        !samePoint(actual.players[side].position, final.players[side].position))) {
      throw new ReplayMismatch('Mô phỏng lại không ra đúng trạng thái cuối của bản ghi.')
    }
  }
  return frames
}

export class SpectatorBuffer {
  private readonly matches = new Map<string, Broadcast[]>()
  private readonly horizon = (maximumSpectatorDelay + 4) * 1000

  capture(matchId: string, at: number, read: () => Broadcast | null, force = false) {
    const frames = this.matches.get(matchId) ?? []
    const latest = frames.at(-1)
    if (!force && latest && at - latest.frame.at < 250) return
    const next = read()
    if (!next) return
    frames.push(next)
    while (frames.length > 1 && frames[1].frame.at < at - this.horizon) frames.shift()
    this.matches.set(matchId, frames)
  }

  delayed(matchId: string, now: number, delaySeconds: number) {
    const cutoff = now - delaySeconds * 1000
    const frames = this.matches.get(matchId) ?? []
    // Frames are in time order; find the last one at or before the cutoff.
    let low = 0
    let high = frames.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (frames[middle].frame.at <= cutoff) low = middle + 1
      else high = middle
    }
    return low > 0 ? frames[low - 1] : null
  }

  clear(matchId: string) { this.matches.delete(matchId) }

  prune(now: number) {
    for (const [match, frames] of this.matches) {
      if ((frames.at(-1)?.frame.at ?? 0) < now - this.horizon) this.clear(match)
    }
  }
}
