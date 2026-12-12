import { directionNames, gridBeforeExit, neighbor, optimalRoute, samePoint, shortestPath } from './maze'
import type { Difficulty, Direction, Point } from './maze'
import { withBlockedCells } from './tactical-map'
import { doorPositions } from './tactics'
import { remainingKeys } from './round'
import type { Round } from './round'

const reaction = { easy: 11, normal: 6, hard: 2 } as const

export function createBot(difficulty: Difficulty) {
  let path: Point[] = []
  let previousDirection: Direction | undefined
  let observedPosition: Point | undefined
  let readyTick = 0
  let lastDoors = ''
  return (round: Round): Direction | undefined => {
    if (round.phase !== 'PLAYING' || !round.hasOpponent) return

    const { tick, players: { orange } } = round
    const doors = doorPositions(round.tactics, tick + 1)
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
        const next = optimalRoute(maze, position, remaining).next
        path = shortestPath(remaining.length === 0 ? maze : gridBeforeExit(maze), position, next)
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
