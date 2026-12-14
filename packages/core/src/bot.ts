import { directionNames, distancesFrom, gridBeforeExit, neighbor, optimalRoute, samePoint, shortestPath } from './maze'
import type { Difficulty, Direction, Maze, Point } from './maze'
import { cellIndex, manhattan, withBlockedCells } from './tactical-map'
import { nearby } from './visibility'
import type { ViewMode } from './visibility'
import { canPlaceTrap, doorPositions } from './tactics'
import type { Slot, TacticalAction } from './tactics'
import { remainingKeys } from './round'
import type { Round } from './round'

const reaction = { easy: 11, normal: 6, hard: 2 } as const

/**
 * In fog the bot plays by the same sight rules as a person: it remembers the cells it has seen, assumes any
 * unseen cell is open, heads for the keys it has spotted and explores the nearest unseen cell otherwise. The
 * exit is always the centre of the board, so it is known from the start.
 */
function fogPlan(maze: Maze, seen: ReadonlySet<number>, position: Point, remaining: readonly Point[]) {
  const belief: Maze = { ...maze, cells: maze.cells.map((cell, i) => seen.has(i) ? cell : 1) }
  if (remaining.length === 0) return shortestPath(belief, position, maze.exit)
  const spotted = remaining.filter((key) => seen.has(cellIndex(key, maze.size)))
  const locked = gridBeforeExit(belief)
  if (spotted.length) return shortestPath(locked, position, optimalRoute(belief, position, spotted).next)
  const distances = distancesFrom(locked, position)
  let target = -1
  for (let i = 0; i < distances.length; i++) {
    if (distances[i] > 0 && !seen.has(i) && (target === -1 || distances[i] < distances[target])) target = i
  }
  return target === -1 ? [] : shortestPath(locked, position, { x: target % maze.size, y: Math.floor(target / maze.size) })
}

export function createBot(difficulty: Difficulty, mode: ViewMode = 'full') {
  const seen = new Set<number>()
  let path: Point[] = []
  let previousDirection: Direction | undefined
  let observedPosition: Point | undefined
  let readyTick = 0
  let lastDoors = ''
  return (round: Round): Direction | undefined => {
    if (round.phase !== 'PLAYING' || !round.hasOpponent) return

    const { tick, players: { orange } } = round
    let doors = doorPositions(round.tactics, tick + 1)
    if (mode === 'fog') {
      const before = seen.size
      const radar = (round.tactics?.players.orange.effects.radar ?? 0) > tick
      const visible = radar ? null : nearby(round.maze.size, orange.position, round.tactics?.config.visionRadius ?? 4)
      if (visible) for (const i of visible) seen.add(i)
      else for (let i = 0; i < round.maze.cells.length; i++) seen.add(i)
      if (visible) doors = doors.filter((door) => visible.has(cellIndex(door, round.maze.size)))
      if (seen.size !== before) path = []
    }
    const closed = doors.map((p) => `${p.x},${p.y}`).join('|')
    if (closed !== lastDoors) {
      lastDoors = closed
      path = []
      observedPosition = undefined
    }
    const position = orange.position
    if (!observedPosition || !samePoint(position, observedPosition)) {
      const routeIndex = path.findIndex((step) => samePoint(step, position))
      path = routeIndex >= 0 ? path.slice(routeIndex) : []
      if (path.length < 2) {
        const maze = withBlockedCells(round.maze, doors)
        const remaining = remainingKeys(maze, 'orange', orange)
        if (mode === 'fog') path = fogPlan(maze, seen, position, remaining)
        else {
          const next = optimalRoute(maze, position, remaining).next
          path = shortestPath(remaining.length === 0 ? maze : gridBeforeExit(maze), position, next)
        }
      }
      const next = path[1]
      const direction = next && directionNames.find((heading) => samePoint(neighbor(position, heading), next))
      readyTick = Math.max(tick, orange.nextMoveTick - 1) +
        (direction !== previousDirection ? reaction[difficulty] : 0)
      previousDirection = direction
      observedPosition = position
    }
    return tick >= readyTick ? previousDirection : undefined
  }
}

/** Shortest steps left to collect the remaining keys and reach the exit, or -1 when the route is cut. */
function routeLength(maze: Maze, from: Point, remaining: readonly Point[]) {
  const { distance } = optimalRoute(maze, from, remaining)
  return Number.isFinite(distance) ? distance : -1
}

/**
 * When the practice bot uses an item. On Easy it fires whatever it holds as soon as it can. From Normal up it
 * keeps each item for its moment: a boost for a long stretch, a shield when an enemy trap is close, a trap on
 * the cell the opponent is about to cross, and a radar in fog while no key is in sight. In fog it only reacts to
 * what it can see, like a person.
 */
export function botAction(round: Round, difficulty: Difficulty, mode: ViewMode = 'full'): TacticalAction | undefined {
  const tactics = round.tactics
  if (!round.hasOpponent || round.phase !== 'PLAYING' || !tactics) return
  const tick = round.tick + 1
  const actor = tactics.players.orange
  if (actor.cooldownUntil > tick) return
  const { orange, blue } = round.players
  const slots = actor.slots
  const use = (slot: number): TacticalAction => ({ kind: 'use', slot: slot as Slot })
  if (difficulty === 'easy') {
    const slot = slots.findIndex((item) => item && (item !== 'trap' || canPlaceTrap(round.maze, tactics, orange.position)))
    return slot === -1 ? undefined : use(slot)
  }

  const maze = withBlockedCells(round.maze, doorPositions(tactics, tick))
  const visible = mode === 'fog' && actor.effects.radar <= round.tick
    ? nearby(maze.size, orange.position, tactics.config.visionRadius) : null
  const sees = (p: Point) => !visible || visible.has(cellIndex(p, maze.size))
  const remaining = remainingKeys(maze, 'orange', orange)
  const full = slots.every((item) => item !== null)

  for (let slot = 0; slot < slots.length; slot++) {
    const item = slots[slot]
    if (!item) continue
    if (item === 'speed' && actor.effects.speed <= round.tick) {
      // Fog hides the route: while keys remain the way is long anyway; towards the exit, distance decides.
      const left = mode === 'fog' ? remaining.length ? Infinity : manhattan(orange.position, maze.exit) : routeLength(maze, orange.position, remaining)
      if (left >= 10 || (full && left > 3)) return use(slot)
    }
    if (item === 'shield' && actor.effects.shield <= round.tick) {
      const threat = tactics.traps.some((trap) => trap.owner === 'blue' && sees(trap.position) && manhattan(trap.position, orange.position) <= 5)
      const opponentArmed = sees(blue.position) && manhattan(blue.position, orange.position) <= 3 &&
        tactics.players.blue.slots.includes('trap')
      if (threat || opponentArmed) return use(slot)
    }
    if (item === 'trap' && canPlaceTrap(round.maze, tactics, orange.position)) {
      if (sees(blue.position) && !samePoint(blue.position, orange.position)) {
        // On the opponent's way to its next objective, a few steps ahead of it.
        const left = remainingKeys(maze, 'blue', blue)
        const target = optimalRoute(maze, blue.position, left).next
        const way = shortestPath(left.length ? gridBeforeExit(maze) : maze, blue.position, target)
        const at = way.findIndex((step) => samePoint(step, orange.position))
        if (at >= 2) return use(slot)
      }
      // Everyone has to come to the centre in the end.
      if (manhattan(orange.position, maze.exit) === 1 || (full && manhattan(orange.position, maze.exit) <= 3)) return use(slot)
    }
    if (item === 'radar' && actor.effects.radar <= round.tick) {
      if (mode === 'full') return use(slot)
      const spotted = remaining.some((key) => sees(key))
      if (remaining.length && !spotted) return use(slot)
    }
  }
}
