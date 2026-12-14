import { distancesFrom, generateMaze, gridBeforeExit, rotate, samePoint, sides, walkable } from './maze'
import type { Difficulty, Maze, Point } from './maze'

export const itemKinds = ['radar', 'speed', 'trap', 'shield'] as const
export type ItemKind = typeof itemKinds[number]
export type Pickup = Readonly<{ id: number; position: Point; kind: ItemKind }>
export type Door = Readonly<{ id: number; position: Point; control: Point }>
export type TacticalLayout = Readonly<{ pickups: readonly Pickup[]; doors: readonly Door[] }>

export const cellIndex = (p: Point, size: number) => p.y * size + p.x
export const cellPoint = (i: number, size: number): Point => ({ x: i % size, y: Math.floor(i / size) })
export const manhattan = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
export const objectives = (maze: Maze) => [maze.exit, ...sides.flatMap((side) => [maze.starts[side], ...maze.keys[side]])]

export function withBlockedCells<T extends Pick<Maze, 'size' | 'cells'>>(grid: T, positions: readonly Point[]): T {
  if (positions.length === 0) return grid
  const cells = [...grid.cells]
  for (const p of positions) cells[cellIndex(p, grid.size)] = 0
  return { ...grid, cells }
}

function allCorridorsReachable(maze: Maze, blocked: readonly Point[]) {
  const grid = gridBeforeExit(withBlockedCells(maze, blocked))
  const distances = distancesFrom(grid, maze.starts.blue)
  return grid.cells.every((value, index) => value === 0 || distances[index] >= 0) &&
    blocked.every((p) => !samePoint(p, maze.exit)) &&
    distancesFrom(withBlockedCells(maze, blocked), maze.exit)[cellIndex(maze.starts.blue, maze.size)] >= 0
}

function makeLayout(maze: Maze): TacticalLayout | null {
  const size = maze.size
  const other = (position: Point) => rotate(position, size)
  const reserved = new Set(objectives(maze).map((p) => cellIndex(p, size)))
  const base = gridBeforeExit(maze)
  const distances = distancesFrom(base, maze.starts.blue)
  const distance = (p: Point) => distances[cellIndex(p, size)]
  const open = base.cells.flatMap((cell, index) => cell === 1 ? [cellPoint(index, size)] : [])
  const available = (p: Point) => !reserved.has(cellIndex(p, size)) && !reserved.has(cellIndex(other(p), size))
  const reserve = (p: Point) => {
    reserved.add(cellIndex(p, size))
    reserved.add(cellIndex(other(p), size))
  }

  const radar = open.filter(available).filter((p) => distance(p) >= 2 && distance(p) <= 4)
    .sort((a, b) => distance(a) - distance(b))[0]
  if (!radar) return null
  reserve(radar)

  const door = open.filter((p) => available(p) && (p.x % 2 !== p.y % 2) && distance(p) >= 6 && distance(p) < distance(other(p)))
    .sort((a, b) => manhattan(a, maze.exit) - manhattan(b, maze.exit))
    .find((p) => allCorridorsReachable(maze, [p, other(p)]))
  if (!door) return null
  reserve(door)
  const control = open.filter(available).filter((p) => distance(p) >= 4 && distance(p) < distance(other(p)))
    .sort((a, b) => Math.abs(manhattan(a, door) - 3) - Math.abs(manhattan(b, door) - 3) || distance(a) - distance(b))[0]
  if (!control) return null
  reserve(control)

  const positions = new Map<ItemKind, Point>([['radar', radar]])
  for (const [kind, target] of [['speed', 7], ['trap', 12], ['shield', 17]] as const) {
    const position = open.filter(available).filter((p) => distance(p) >= 5 && distance(p) <= distance(other(p)))
      .sort((a, b) => Math.abs(distance(a) - target) - Math.abs(distance(b) - target))[0]
    if (!position) return null
    positions.set(kind, position)
    reserve(position)
  }
  return {
    pickups: itemKinds.flatMap((kind, i) => {
      const position = positions.get(kind)!
      return [{ id: i * 2, position, kind }, { id: i * 2 + 1, position: other(position), kind }]
    }),
    doors: [{ id: 0, position: door, control }, { id: 1, position: other(door), control: other(control) }],
  }
}

export function validateTacticalMap(maze: Maze, layout: TacticalLayout) {
  const locations = [...objectives(maze), ...layout.pickups.map((item) => item.position),
    ...layout.doors.flatMap((door) => [door.position, door.control])]
  if (!locations.every((p) => walkable(maze, p)) ||
    new Set(locations.map((p) => cellIndex(p, maze.size))).size !== locations.length ||
    layout.pickups.length !== itemKinds.length * 2 || layout.doors.length !== 2) return false
  const mirrored = (a: Point, b: Point) => samePoint(rotate(a, maze.size), b)
  const [first, second] = layout.doors
  if (!mirrored(first.position, second.position) || !mirrored(first.control, second.control)) return false
  const field = distancesFrom(gridBeforeExit(maze), maze.starts.blue)
  const distance = (position: Point) => field[cellIndex(position, maze.size)]
  const radars = layout.pickups.filter((item) => item.kind === 'radar')
  return itemKinds.every((kind) => {
    const pair = layout.pickups.filter((item) => item.kind === kind)
    return pair.length === 2 && mirrored(pair[0].position, pair[1].position)
  }) && radars.some(({ position }) => distance(position) >= 2 && distance(position) <= 4) &&
    allCorridorsReachable(maze, layout.doors.map((door) => door.position))
}

/** Rebuilds the board of a game from the seed of the maze it used (`Maze.seed`, not the room's draw). */
export function tacticalMazeFromSeed(difficulty: Difficulty, mazeSeed: number) {
  const maze = generateMaze(difficulty, mazeSeed)
  const layout = makeLayout(maze)
  if (!layout || !validateTacticalMap(maze, layout)) throw new Error('Seed không tạo được bản đồ chiến thuật hợp lệ.')
  return { maze, layout }
}

export function generateTacticalMaze(difficulty: Difficulty, seed: number) {
  for (let attempt = 0; attempt < 32; attempt++) {
    const maze = generateMaze(difficulty, (seed + Math.imul(attempt, 0x9e3779b9)) >>> 0)
    const layout = makeLayout(maze)
    if (layout && validateTacticalMap(maze, layout)) return { maze, layout }
  }
  throw new Error('Không tìm được vị trí vật phẩm và cửa chiến thuật cân bằng.')
}
