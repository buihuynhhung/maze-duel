import { neighbor, optimalRoute, samePoint, sides, walkable } from './maze'
import type { Direction, Maze, Point, Side } from './maze'
import { afterMovement, beforeMovement, doorPositions, movementRate } from './tactics'
import type { TacticalActions, TacticalState } from './tactics'
import { tickMs } from './timing'

export { tickMs } from './timing'
export const countdownTicks = 60
export const moveTicks = 3
export const defaultSeconds = 180
const allKeys = 0b111

export type RoundPhase = 'WAITING' | 'COUNTDOWN' | 'PLAYING' | 'ROUND_END'
export type Reason = 'exit' | 'same-tick' | 'keys' | 'distance' | 'last-key' | 'tie' | 'time'
export type RoundResult = { winner: Side | null; reason: Reason }
export type Player = Readonly<{
  position: Point
  keys: number
  lastKeyTick: number | null
  nextMoveTick: number
}>
export type Round = Readonly<{
  maze: Maze
  hasOpponent: boolean
  phase: RoundPhase
  tick: number
  durationTicks: number
  players: Readonly<Record<Side, Player>>
  result: RoundResult | null
  tactics?: TacticalState
}>
export type Inputs = Readonly<Partial<Record<Side, Direction>>>

export function createRound(maze: Maze, hasOpponent: boolean, durationSeconds = defaultSeconds, tactics?: TacticalState): Round {
  const player = (side: Side): Player => ({
    position: maze.starts[side], keys: 0, lastKeyTick: null, nextMoveTick: 0,
  })
  return {
    maze,
    hasOpponent,
    phase: 'WAITING',
    tick: 0,
    durationTicks: Math.ceil(durationSeconds * 1000 / tickMs),
    players: { blue: player('blue'), orange: player('orange') },
    result: null,
    tactics,
  }
}

export function startRound(round: Round): Round {
  return round.phase === 'WAITING' ? { ...round, phase: 'COUNTDOWN' } : round
}

export function keyCount(player: Player) {
  return (player.keys & 1) + ((player.keys >> 1) & 1) + ((player.keys >> 2) & 1)
}

export function remainingKeys(maze: Maze, side: Side, player: Player) {
  return maze.keys[side].filter((_, i) => (player.keys & (1 << i)) === 0)
}

export function nextPosition(
  maze: Pick<Maze, 'size' | 'cells'> & { exit: Point | null },
  player: Player, direction: Direction, closed: readonly Point[] = [],
) {
  const position = neighbor(player.position, direction)
  return walkable(maze, position) && !closed.some((door) => samePoint(door, position)) &&
    (!maze.exit || !samePoint(position, maze.exit) || player.keys === allKeys) ? position : player.position
}

function stepPlayer(
  round: Round, side: Side, direction: Direction | undefined, tick: number, tactics: TacticalState | undefined, closed: readonly Point[],
): Player {
  const player = round.players[side]
  if (!direction || tick < player.nextMoveTick) return player
  const position = nextPosition(round.maze, player, direction, closed)
  if (position === player.position) return player
  const i = round.maze.keys[side].findIndex((key) => samePoint(key, position))
  const keys = i === -1 ? player.keys : player.keys | (1 << i)
  const startOfStep = tick - player.nextMoveTick < 1 ? player.nextMoveTick : tick
  return {
    position,
    keys,
    lastKeyTick: keys === player.keys ? player.lastKeyTick : tick,
    nextMoveTick: startOfStep + moveTicks / movementRate(tactics, side, tick),
  }
}

export function resultOnTimeout(round: Round): RoundResult {
  if (!round.hasOpponent) return { winner: null, reason: 'time' }
  const { maze, players: { blue, orange } } = round
  const keyDifference = keyCount(blue) - keyCount(orange)
  if (keyDifference !== 0) return { winner: keyDifference > 0 ? 'blue' : 'orange', reason: 'keys' }

  const distance = (side: Side, player: Player) =>
    optimalRoute(maze, player.position, remainingKeys(maze, side, player)).distance
  const [blueDistance, orangeDistance] = [distance('blue', blue), distance('orange', orange)]
  if (blueDistance !== orangeDistance) {
    return { winner: blueDistance < orangeDistance ? 'blue' : 'orange', reason: 'distance' }
  }
  if (blue.lastKeyTick !== null && orange.lastKeyTick !== null && blue.lastKeyTick !== orange.lastKeyTick) {
    return { winner: blue.lastKeyTick < orange.lastKeyTick ? 'blue' : 'orange', reason: 'last-key' }
  }
  return { winner: null, reason: 'tie' }
}

export function advanceRound(round: Round, inputs: Inputs = {}, actions: TacticalActions = {}): Round {
  if (round.phase === 'WAITING' || round.phase === 'ROUND_END') return round
  if (round.phase === 'COUNTDOWN') {
    return round.tick + 1 === countdownTicks
      ? { ...round, phase: 'PLAYING', tick: 0 }
      : { ...round, tick: round.tick + 1 }
  }

  const tick = round.tick + 1
  const tactics = beforeMovement(round, actions, tick)
  const doors = doorPositions(tactics, tick)
  const moved = {
    blue: stepPlayer(round, 'blue', inputs.blue, tick, tactics, doors),
    orange: round.hasOpponent ? stepPlayer(round, 'orange', inputs.orange, tick, tactics, doors) : round.players.orange,
  }
  const effects = afterMovement(round, tactics, moved, tick)
  // Every change of speed (boost or slow, starting or ending) rescales the rest of the step in progress, so
  // a boost and a trap take effect at once and both stop at once. The step was timed at the previous tick's
  // rate, or at this tick's pre-movement rate when the player stepped just now.
  function rescaled(side: Side) {
    const player = moved[side]
    if (player.nextMoveTick <= tick) return player
    const stepped = player !== round.players[side]
    const before = stepped ? movementRate(tactics, side, tick) : movementRate(round.tactics, side, tick - 1)
    const after = movementRate(effects, side, tick)
    return before === after ? player : {
      ...player, nextMoveTick: tick + (player.nextMoveTick - tick) * before / after,
    }
  }
  const players = { blue: rescaled('blue'), orange: rescaled('orange') }
  const next = { ...round, players, tick, tactics: effects }
  const finishers = (round.hasOpponent ? sides : ['blue'] as const).filter((side) =>
    players[side].keys === allKeys && samePoint(players[side].position, round.maze.exit))
  let result: RoundResult | null = null
  if (finishers.length === 2) result = { winner: null, reason: 'same-tick' }
  else if (finishers.length === 1) result = { winner: finishers[0], reason: 'exit' }
  else if (tick >= round.durationTicks) result = resultOnTimeout(next)

  return result ? { ...next, phase: 'ROUND_END', result } : next
}

export function secondsRemaining(round: Pick<Round, 'phase' | 'tick' | 'durationTicks'>) {
  const ticks = round.phase === 'COUNTDOWN' ? countdownTicks - round.tick : round.durationTicks - round.tick
  return Math.max(0, Math.ceil(ticks * tickMs / 1000))
}
