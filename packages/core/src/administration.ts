import type { Difficulty, Point, Side } from './maze'
import type { RoundResult } from './round'
import type { RoomPhase } from './friendly'
import type { TacticalConfig } from './tactics'
import type { MatchView, PlayerRef, Stage, TournamentStatus } from './tournament'
import type { BoardField, PublicMaze, ViewMode } from './visibility'

export const defaultSpectatorDelay = 30
export const minimumSpectatorDelay = 5
export const maximumSpectatorDelay = 120
export const replayAlgorithm = 'maze-duel-grid-v1'

export type EventOperations = {
  spectatorEnabled: boolean
  spectatorDelay: number
  roundSeconds: number
  tactics: TacticalConfig
  stageModes: Partial<Record<Stage, ViewMode>>
}
export type AdminAction =
  | { kind: 'pause' | 'resume' | 'restart' | 'extend' }
  | { kind: 'award'; winner: Side; ground: 'absence' | 'technical' | 'draw' }
  | { kind: 'void'; gameNumber: number }
export type AdminRequest = AdminAction & { requestId: string; reason: string }

export type AuditRecord = {
  id: number
  matchId: string | null
  actor: PlayerRef | null
  at: number
  action: string
  reason: string
  before: unknown
  after: unknown
}

export type BroadcastFrame = {
  at: number
  phase: RoomPhase
  roundPhase: 'WAITING' | 'COUNTDOWN' | 'PLAYING' | 'ROUND_END'
  tick: number
  durationTicks: number
  players: Record<Side, { position: Point } | null>
  keyCounts: Record<Side, number>
  field: BoardField
  result: RoundResult | null
}
export type Broadcast = {
  roundNumber: number
  layout: PublicMaze
  names: Record<Side, string>
  frame: BroadcastFrame
}
export type SpectatorView = { delay: number; broadcast: Broadcast | null }
/** Pushed to spectators: the whole broadcast when a round begins or a viewer may lack its layout, otherwise only the frame. */
export type WatchUpdate = { matchId: string } & ({ broadcast: Broadcast } | { roundNumber: number; frame: BroadcastFrame })
export type WatchReply = { ok: true; value: SpectatorView } | { ok: false; error: string }
export type ReplayStatus = 'finished' | 'aborted' | 'voided'
export type ReplaySummary = {
  id: string
  roundNumber: number
  startedAt: number
  duration: number
  status: ReplayStatus
}
export type ReplayView = ReplaySummary & {
  matchId: string
  names: Record<Side, string>
  layout: PublicMaze
  frames: BroadcastFrame[]
}
export type OperationMatch = MatchView & {
  live: { phase: RoomPhase; connected: Record<Side, boolean>; round: number } | null
  replays: number
}
export type OperationsView = EventOperations & {
  title: string
  difficulty: Difficulty
  mode: ViewMode
  status: TournamentStatus
  matches: OperationMatch[]
}
