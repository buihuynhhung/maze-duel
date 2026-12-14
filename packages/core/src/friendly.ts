import type { Difficulty, Direction, Side } from './maze'
import type { RoundResult } from './round'
import type { TacticalAction } from './tactics'
import type { PublicMaze, RoundFrame, ViewMode } from './visibility'
import type { Series } from './tournament'
import type { WatchReply, WatchUpdate } from './administration'

export const roomCodePattern = /^[2-9A-HJ-NP-Z]{6}$/
export const reconnectMs = 30_000
export const inputHeartbeatMs = 100
export const inputLeaseMs = 400

export type RoomPhase = 'WAITING' | 'READY' | 'COUNTDOWN' | 'PLAYING' | 'RECONNECTING' | 'PAUSED' | 'ROUND_END' | 'CANCELLED'
/**
 * Fog as it travels to a player. Every change bumps `version`. A message carries either the whole map (`cells`),
 * the cells that changed since `from`, or nothing when the view is unchanged. A client whose copy is not at the
 * expected version asks for a full copy with `room:sync`.
 */
export type FogWire = { size: number; version: number; cells?: string; from?: number; changes?: number[] }
export type WireFrame = Omit<RoundFrame, 'fog'> & { fog?: FogWire }
export type Seat = { name: string; ready: boolean; connected: boolean; ackSeq?: number }
export type RoomSnapshot = {
  code: string
  revision: number
  difficulty: Difficulty
  mode: ViewMode
  phase: RoomPhase
  seats: Record<Side, Seat | null>
  roundNumber: number
  round: WireFrame | null
  layout?: PublicMaze
  serverTime: number
  reconnectDeadline: number | null
  resumeAt: number | null
  cancelled: 'timeout' | 'left' | null
  official?: Series
}

export const friendlyIdleMs = 15 * 60 * 1000
export type RoomClosedReason = 'idle' | 'bracket'
export type CommandError = 'invalid' | 'missing' | 'full' | 'session' | 'already' | 'inactive' | 'limited' | 'busy' |
  'sign-in' | 'forbidden' | 'scheduled' | 'quota'
export type Reply<T = undefined> = { ok: true; value: T } | { ok: false; error: CommandError }
export type Session = { code: string; token: string; side: Side }
export type Entry = { session: Session; snapshot: RoomSnapshot }
export type MoveInput = { seq: number; roundNumber: number; direction: Direction | null }
export type ActionInput = { seq: number; roundNumber: number; action: TacticalAction }

export interface ClientEvents {
  'room:create': (payload: { name: string; difficulty: Difficulty; mode: ViewMode }, reply: (value: Reply<Entry>) => void) => void
  'room:join': (payload: { name: string; code: string }, reply: (value: Reply<Entry>) => void) => void
  'room:resume': (payload: Pick<Session, 'code' | 'token'>, reply: (value: Reply<Entry>) => void) => void
  'match:enter': (payload: { matchId: string }, reply: (value: Reply<Entry>) => void) => void
  'room:ready': (payload: { ready: boolean }, reply: (value: Reply) => void) => void
  'room:leave': (reply: (value: Reply) => void) => void
  'game:input': (payload: MoveInput) => void
  'game:action': (payload: ActionInput) => void
  'clock:ping': (reply: (serverTime: number) => void) => void
  /** Requests a complete snapshot, used when fog changes arrived on top of a copy the client no longer has. */
  'room:sync': (reply: (value: Reply<RoomSnapshot>) => void) => void
  /** Joins the delayed audience of an official match; a socket watches one match at a time. */
  'watch:join': (payload: { matchId: string }, reply: (value: WatchReply) => void) => void
}

export interface ServerEvents {
  'room:snapshot': (snapshot: RoomSnapshot) => void
  'room:replaced': () => void
  /** `idle`: a friendly room nobody used for a while; `bracket`: an official room whose pairing changed. */
  'room:closed': (reason: RoomClosedReason) => void
  'watch:update': (update: WatchUpdate) => void
  /** The organizers turned spectating off; the text says why. */
  'watch:closed': (message: string) => void
}

/** A finished friendly game as its player sees it in their history. */
export type FriendlyRecord = {
  at: number
  difficulty: Difficulty
  mode: ViewMode
  side: Side
  opponent: string
  outcome: 'win' | 'loss' | 'draw'
  reason: RoundResult['reason']
}
/** Leaderboard row: only games between two different signed-in accounts count. */
export type FriendlyStanding = { id: string; name: string; wins: number; draws: number; losses: number }
