import { directionNames, distancesFrom, gridBeforeExit, neighbor, optimalRoute, samePoint, shortestPath } from './maze'
import type { Difficulty, Direction, Maze, Point } from './maze'
import { cellIndex, withBlockedCells } from './tactical-map'
import { nearby } from './visibility'
import type { ViewMode } from './visibility'
import { doorPositions } from './tactics'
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
