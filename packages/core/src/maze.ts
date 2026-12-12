export const sizes = { easy: 15, normal: 21, hard: 25 } as const
export type Difficulty = keyof typeof sizes
export type Side = 'blue' | 'orange'
export type Direction = 'up' | 'right' | 'down' | 'left'
export type Point = Readonly<{ x: number; y: number }>

export const directions: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}
export const sides = ['blue', 'orange'] as const
export const directionNames = Object.keys(directions) as Direction[]
export const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y
export const neighbor = (p: Point, direction: Direction): Point => ({
  x: p.x + directions[direction].x,
  y: p.y + directions[direction].y,
})

export interface Maze {
  readonly size: number
  readonly seed: number
  readonly cells: ReadonlyArray<number>
  readonly starts: Readonly<Record<Side, Point>>
  readonly keys: Readonly<Record<Side, readonly Point[]>>
  readonly exit: Point
}

type Grid = Pick<Maze, 'size' | 'cells'>
const index = (p: Point, size: number) => p.y * size + p.x
const point = (i: number, size: number): Point => ({ x: i % size, y: Math.floor(i / size) })
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export const rotate = (p: Point, size: number): Point => ({
  x: size - p.x - 1,
  y: size - p.y - 1,
})

export function walkable(grid: Grid, p: Point) {
  return p.x >= 0 && p.x < grid.size && p.y >= 0 && p.y < grid.size &&
    grid.cells[index(p, grid.size)] === 1
}

function randomFrom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ state >>> 15, state | 1)
    value ^= value + Math.imul(value ^ value >>> 7, value | 61)
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }
}

function shuffled<T>(values: readonly T[], random: () => number): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const value = result[i]
    result[i] = result[j]
    result[j] = value
  }
  return result
}

export function generateMaze(difficulty: Difficulty, seed: number): Maze {
  const size = sizes[difficulty]
  const cells = Array<number>(size * size).fill(0)
  const random = randomFrom(seed)
  const nodes: Point[] = []
  const open = (p: Point) => { cells[index(p, size)] = 1 }
  const pairId = (p: Point) => Math.min(index(p, size), index(rotate(p, size), size))

  for (let y = 1; y < size - 1; y += 2) {
    for (let x = 1; x < size - 1; x += 2) {
      const p = { x, y }
      nodes.push(p)
      open(p)
    }
  }

  const edges = new Map<number, Point[]>()
  for (const node of nodes) {
    edges.set(pairId(node), [])
  }
  for (const node of nodes) {
    for (const direction of ['right', 'down'] as const) {
      const next = neighbor(neighbor(node, direction), direction)
      if (next.x >= size - 1 || next.y >= size - 1) continue
      edges.get(pairId(node))!.push(midpoint(node, next))
      edges.get(pairId(next))!.push(midpoint(node, next))
    }
  }

  const exit = { x: (size - 1) / 2, y: (size - 1) / 2 }
  const hub = exit.x % 2 ? exit : { x: exit.x - 1, y: exit.y - 1 }
  const visited = new Set<number>()
  const openPair = (p: Point) => {
    open(p)
    open(rotate(p, size))
  }
  const visit = (id: number) => {
    visited.add(id)
    for (const wall of shuffled(edges.get(id)!, random)) {
      const endpoints: readonly [Point, Point] = wall.x % 2 === 0
        ? [{ x: wall.x - 1, y: wall.y }, { x: wall.x + 1, y: wall.y }]
        : [{ x: wall.x, y: wall.y - 1 }, { x: wall.x, y: wall.y + 1 }]
      const other = pairId(endpoints[0]) === id ? pairId(endpoints[1]) : pairId(endpoints[0])
      if (visited.has(other)) continue
      openPair(wall)
      visit(other)
    }
  }
  visit(pairId(hub))

  // A loop around the gate keeps both halves connected while the gate is locked.
  open(exit)
  const radius = exit.x % 2 === 0 ? 1 : 2
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (Math.max(Math.abs(x), Math.abs(y)) === radius) {
        open({ x: exit.x + x, y: exit.y + y })
      }
    }
  }
  const shortcuts = [...new Map([...edges.values()].flat()
    .filter((wall) => cells[index(wall, size)] === 0)
    .map((wall) => [pairId(wall), wall])).values()]
  for (const wall of shuffled(shortcuts, random).slice(0, Math.ceil(nodes.length * 0.12))) {
    openPair(wall)
  }

  const start = { x: 1, y: size - 2 }
  const reserved = new Set([pairId(start), pairId(hub)])
  const blue = [
    { x: size * 0.20, y: size * 0.27 },
    { x: size * 0.72, y: size * 0.72 },
    { x: size * 0.72, y: size * 0.40 },
  ].map((target) => {
    const chosen = nodes
      .filter((p) => !reserved.has(pairId(p)))
      .map((p) => ({
        point: p,
        score: Math.abs(p.x - target.x) + Math.abs(p.y - target.y) + random() * 3,
      }))
      .sort((a, b) => a.score - b.score)[0].point
    reserved.add(pairId(chosen))
    return chosen
  })
  const maze: Maze = {
    size,
    cells,
    seed: seed >>> 0,
    exit,
    starts: { blue: start, orange: rotate(start, size) },
    keys: { blue, orange: blue.map((p) => rotate(p, size)) },
  }
  if (!validateMaze(maze)) throw new Error('Mê cung không liên thông hoặc mất cân bằng.')
  return maze
}

function search(grid: Grid, start: Point) {
  const parents = new Int32Array(grid.cells.length).fill(-1)
  const distances = new Int32Array(grid.cells.length).fill(-1)
  if (!walkable(grid, start)) return { parents, distances }
  const origin = index(start, grid.size)
  distances[origin] = 0
  const queue = [origin]
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    for (const direction of directionNames) {
      const next = neighbor(point(current, grid.size), direction)
      const nextIndex = index(next, grid.size)
      if (!walkable(grid, next) || distances[nextIndex] !== -1) continue
      distances[nextIndex] = distances[current] + 1
      parents[nextIndex] = current
      queue.push(nextIndex)
    }
  }
  return { parents, distances }
}

export function distancesFrom(grid: Grid, start: Point) {
  return search(grid, start).distances
}

export function shortestPath(grid: Grid, start: Point, destination: Point): Point[] {
  if (!walkable(grid, destination)) return []
  const { parents, distances } = search(grid, start)
  const end = index(destination, grid.size)
  if (distances[end] < 0) return []
  const path: Point[] = []
  for (let current = end; current !== -1; current = parents[current]) {
    path.push(point(current, grid.size))
  }
  return path.reverse()
}

export function gridBeforeExit(maze: Grid & Pick<Maze, 'exit'>): Grid {
  const cells = [...maze.cells]
  cells[index(maze.exit, maze.size)] = 0
  return { size: maze.size, cells }
}

export function optimalRoute(maze: Maze, start: Point, remaining: readonly Point[]) {
  const targets = [start, ...remaining, maze.exit]
  const locked = gridBeforeExit(maze)
  const fields = targets.slice(0, -1).map((p) => search(locked, p).distances)
  const toExit = search(maze, maze.exit).distances
  const distance = (from: number, to: number) => {
    const value = to === targets.length - 1
      ? toExit[index(targets[from], maze.size)]
      : fields[from][index(targets[to], maze.size)]
    return value < 0 ? Infinity : value
  }
  const solve = (from: number, rest: number[]): { distance: number; next: Point } => {
    if (rest.length === 0) return { distance: distance(from, targets.length - 1), next: maze.exit }
    return rest.reduce((best, next) => {
      const total = distance(from, next) + solve(next, rest.filter((id) => id !== next)).distance
      return total < best.distance ? { distance: total, next: targets[next] } : best
    }, { distance: Infinity, next: maze.exit })
  }
  return solve(0, remaining.map((_, i) => i + 1))
}

export function validateMaze(maze: Maze) {
  const { size, cells, starts, keys, exit } = maze
  if (cells.length !== size * size || !samePoint(rotate(exit, size), exit) ||
    !samePoint(rotate(starts.blue, size), starts.orange) ||
    keys.blue.length !== 3 || keys.orange.length !== 3 ||
    !keys.blue.every((key, i) => samePoint(rotate(key, size), keys.orange[i]))) return false

  const locations = [starts.blue, starts.orange, ...keys.blue, ...keys.orange, exit]
  if (new Set(locations.map((p) => index(p, size))).size !== locations.length ||
    !locations.every((p) => walkable(maze, p))) return false

  const { distances } = search(gridBeforeExit(maze), starts.blue)
  let corridors = 0
  let links = 0
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== cells[cells.length - i - 1]) return false
    if (cells[i] !== 1) continue
    if (distances[i] < 0 && i !== index(exit, size)) return false
    corridors++
    const p = point(i, size)
    if (walkable(maze, neighbor(p, 'right'))) links++
    if (walkable(maze, neighbor(p, 'down'))) links++
  }
  return links >= corridors &&
    optimalRoute(maze, starts.blue, keys.blue).distance === optimalRoute(maze, starts.orange, keys.orange).distance
}
