import type { Difficulty, Side } from './maze'
import type { ViewMode } from './visibility'

export const stages = ['qualifier', 'round32', 'round16', 'quarter', 'semi', 'final', 'bronze'] as const
export type Stage = typeof stages[number]
export type BestOf = 1 | 3 | 5
export const defaultFormats: Record<Stage, BestOf> = {
  qualifier: 3, round32: 3, round16: 3, quarter: 3, semi: 3, final: 5, bronze: 5,
}
export const breakMs = 15_000
export const winTarget = (format: BestOf) => (format + 1) / 2
export type Role = 'player' | 'organizer'
export type Account = { id: string; name: string; email: string; role: Role }
export type PlayerRef = Pick<Account, 'id' | 'name'>
export type RegistrationStatus = 'pending' | 'approved' | 'rejected'
export type Registration = PlayerRef & { email: string; status: RegistrationStatus; seed: number | null }
export type TournamentStatus = 'open' | 'running' | 'complete'
export type MatchStatus = 'pending' | 'ready' | 'active' | 'complete' | 'bye' | 'review'
/** Why a match waits for the organizers: the draw limit or a player who did not reconnect in time. */
export type ReviewReason = 'draws' | 'disconnect'
export type TournamentSettings = {
  title: string; difficulty: Difficulty; mode: ViewMode; formats: Record<Stage, BestOf>; maxDraws: number
}
export type TournamentSummary = TournamentSettings & {
  id: string; status: TournamentStatus; approved: number; registered: number
}
export type Series = {
  matchId: string
  bestOf: BestOf
  status: MatchStatus
  score: Record<Side, number>
  games: number
  draws: number
  nextGameAt: number | null
  winner: Side | null
  review: ReviewReason | null
}
export type MatchView = Series & {
  stage: Stage
  round: number
  number: number
  scheduledAt: number | null
  blue: PlayerRef | null
  orange: PlayerRef | null
  canEnter: boolean
  canWatch: boolean
}
export type Award = { rank: 1 | 2 | 3; player: PlayerRef }
export type TournamentView = TournamentSummary & {
  registration: RegistrationStatus | null
  roster: Registration[]
  matches: MatchView[]
  awards: Award[]
}
export type OfficialRoom = {
  series: Series
  tournamentId?: string
  seats: Record<Side, PlayerRef>
  difficulty: Difficulty
  mode: ViewMode
  roundSeconds?: number
  tactics?: import('./tactics').TacticalConfig
}

export type BracketSlot = {
  round: number
  number: number
  stage: Stage
  blue: string | null
  orange: string | null
}

const stageFor: Record<number, Stage> = {
  64: 'qualifier', 32: 'round32', 16: 'round16', 8: 'quarter', 4: 'semi', 2: 'final',
}

export function buildBracket(entrants: readonly string[]): BracketSlot[] {
  if (entrants.length < 2 || entrants.length > 50 || new Set(entrants).size !== entrants.length) {
    throw new RangeError('Giải cần từ 2 đến 50 người chơi khác nhau.')
  }
  const size = 2 ** Math.ceil(Math.log2(entrants.length))
  let order = [1, 2]
  for (let width = 4; width <= size; width *= 2) {
    order = order.flatMap((seed) => [seed, width + 1 - seed])
  }
  const slots: BracketSlot[] = []
  for (let width = size, round = 0; width >= 2; width /= 2, round++) {
    for (let number = 0; number < width / 2; number++) {
      slots.push({
        round, number, stage: stageFor[width],
        blue: round === 0 ? entrants[order[number * 2] - 1] ?? null : null,
        orange: round === 0 ? entrants[order[number * 2 + 1] - 1] ?? null : null,
      })
    }
  }
  if (entrants.length >= 4) slots.push({ round: Math.log2(size) - 1, number: 1, stage: 'bronze', blue: null, orange: null })
  return slots
}
