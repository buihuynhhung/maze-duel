import { randomUUID } from 'node:crypto'
import { maximumSpectatorDelay, projectRound, replayAlgorithm } from '@maze-duel/core'
import type { Broadcast, BroadcastFrame, Inputs, ReplayStatus, ReplayView, RoomPhase, Round, TacticalActions, TacticalConfig } from '@maze-duel/core'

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

export type ReplayArchive = {
  view: Omit<ReplayView, 'frames'>
  /** Each frame already serialized as JSON when it was captured, so archiving a game costs no large stringify. */
  frames: readonly string[]
  trace: {
    algorithm: string
    seed: number
    size: number
    durationTicks: number
    config: TacticalConfig | null
    inputs: { tick: number; directions: Inputs; actions: TacticalActions }[]
    transitions: { at: number; phase: RoomPhase; tick: number }[]
  }
}

export class ReplayRecorder {
  private readonly id = randomUUID()
  private readonly frames: string[] = []
  private last: Pick<BroadcastFrame, 'at' | 'phase'> | null = null
  private readonly inputs: ReplayArchive['trace']['inputs'] = []
  private readonly transitions: ReplayArchive['trace']['transitions'] = []
  private readonly layout: Broadcast['layout']
  private readonly seed: number
  private readonly durationTicks: number
  private readonly config: ReplayArchive['trace']['config']

  constructor(
    private readonly matchId: string, private readonly roundNumber: number, private readonly startedAt: number,
    private readonly names: Broadcast['names'], round: Round,
  ) {
    this.layout = publicLayout(round)
    this.seed = round.maze.seed
    this.durationTicks = round.durationTicks
    this.config = round.tactics?.config ?? null
  }

  input(tick: number, directions: Inputs, actions: TacticalActions) {
    if (directions.blue || directions.orange || actions.blue || actions.orange) {
      this.inputs.push({ tick, directions, actions })
    }
  }

  capture(round: Round, phase: RoomPhase, at: number, force = false) {
    const previous = this.last
    at = Math.max(at, previous?.at ?? at)
    const changed = previous?.phase !== phase
    if (changed) this.transitions.push({ at, phase, tick: round.tick })
    if (force || changed || !previous || at - previous.at >= 100) {
      this.frames.push(JSON.stringify(broadcastFrame(round, phase, at)))
      this.last = { at, phase }
    }
  }

  archive(status: ReplayStatus, at: number): ReplayArchive {
    return {
      view: {
        id: this.id, matchId: this.matchId, roundNumber: this.roundNumber, startedAt: this.startedAt,
        duration: Math.max(0, at - this.startedAt), status, names: this.names, layout: this.layout,
      },
      frames: [...this.frames],
      trace: { algorithm: replayAlgorithm, seed: this.seed, size: this.layout.size, durationTicks: this.durationTicks,
        config: this.config, inputs: this.inputs, transitions: this.transitions },
    }
  }
}

/** The stored JSON documents of a replay: the playback view and the technical trace. */
export function encodeReplay({ view, frames, trace }: ReplayArchive) {
  const meta = JSON.stringify(view)
  return {
    payload: `${meta.slice(0, -1)},"frames":[${frames.join(',')}]}`,
    trace: JSON.stringify(trace),
  }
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
