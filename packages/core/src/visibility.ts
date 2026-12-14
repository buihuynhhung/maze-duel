import { sides } from './maze'
import type { Maze, Point, Side } from './maze'
import { keyCount } from './round'
import type { Player, Round } from './round'
import { cellIndex, manhattan } from './tactical-map'
import type { Pickup } from './tactical-map'
import type { TacticalEvent, TacticalPlayer, Trap } from './tactics'

export type ViewMode = 'full' | 'fog'
export type PublicMaze = Omit<Maze, 'seed'>
export type BoardTerrain = Pick<Maze, 'size' | 'cells'> & { fog?: string }
export type BoardField = Readonly<{
  starts: Partial<Record<Side, Point>>
  exit: Point | null
  exitOpen: boolean
  keys: readonly { side: Side; position: Point }[]
  pickups: readonly Pickup[]
  traps: readonly Pick<Trap, 'owner' | 'position'>[]
  doors: readonly { position: Point; closed: boolean }[]
  switches: readonly Point[]
}>
export type BoardState = Readonly<{
  maze: BoardTerrain
  players: Readonly<Record<Side, { position: Point } | null>>
  field: BoardField
}>
export type RoundFrame = Pick<Round, 'phase' | 'tick' | 'durationTicks' | 'result'> & {
  players: BoardState['players']
  own: Player
  keyCounts: Readonly<Record<Side, number>>
  personal: TacticalPlayer | null
  events: readonly TacticalEvent[]
  field: BoardField
  fog?: { size: number; cells: string }
}

export function nearby(size: number, position: Point, radius: number) {
  const visible = new Set<number>()
  for (let y = Math.max(0, position.y - radius); y <= Math.min(size - 1, position.y + radius); y++) {
    for (let x = Math.max(0, position.x - radius); x <= Math.min(size - 1, position.x + radius); x++) {
      const p = { x, y }
      if (manhattan(position, p) <= radius) visible.add(cellIndex(p, size))
    }
  }
  return visible
}

export function remember(round: Round, viewer: Side, seen: Set<number>) {
  for (const index of nearby(round.maze.size, round.players[viewer].position, round.tactics?.config.visionRadius ?? 4)) {
    seen.add(index)
  }
}

export function projectRound(round: Round, viewer: Side, mode: ViewMode, seen: ReadonlySet<number>): RoundFrame {
  const { maze, tick, tactics } = round
  const own = round.players[viewer]
  const personal = tactics?.players[viewer] ?? null
  const radar = personal && personal.effects.radar > tick
  const visible = mode === 'fog' && !radar
    ? nearby(maze.size, own.position, tactics?.config.visionRadius ?? 4) : null
  const canSee = (p: Point) => !visible || visible.has(cellIndex(p, maze.size))
  const active = round.hasOpponent ? sides : ['blue'] as const
  const position = (side: Side) => {
    const player = round.players[side]
    return (round.hasOpponent || side === 'blue') && canSee(player.position) ? { position: player.position } : null
  }
  const starts: BoardField['starts'] = {}
  for (const side of active) if (canSee(maze.starts[side])) starts[side] = maze.starts[side]
  const field: BoardField = {
    starts,
    exit: canSee(maze.exit) ? maze.exit : null,
    exitOpen: own.keys === 7,
    keys: active.flatMap((side) => maze.keys[side].flatMap((p, i) =>
      canSee(p) && (round.players[side].keys & (1 << i)) === 0 ? [{ side, position: p }] : [])),
    pickups: tactics?.pickups.filter((item) => canSee(item.position)) ?? [],
    traps: tactics?.traps.filter((trap) => canSee(trap.position)).map(({ owner, position }) => ({ owner, position })) ?? [],
    doors: tactics?.doors.filter((door) => canSee(door.position)).map(({ position, closedUntil }) =>
      ({ position, closed: closedUntil > tick })) ?? [],
    switches: tactics?.doors.filter((door) => canSee(door.control)).map((door) => door.control) ?? [],
  }
  return {
    phase: round.phase, tick, durationTicks: round.durationTicks, result: round.result,
    players: { blue: position('blue'), orange: position('orange') }, own, personal,
    keyCounts: { blue: keyCount(round.players.blue), orange: keyCount(round.players.orange) },
    events: tactics?.events[viewer] ?? [],
    field,
    ...(mode === 'fog' && {
      fog: {
        size: maze.size,
        cells: maze.cells.map((value, i) => !visible || visible.has(i) ? value + 3 : seen.has(i) ? value + 1 : 0).join(''),
      },
    }),
  }
}

export function fogTerrain(fog: NonNullable<RoundFrame['fog']>): BoardTerrain {
  return {
    size: fog.size,
    fog: fog.cells,
    cells: Array.from(fog.cells, (code) => code === '0' ? -1 : code === '2' || code === '4' ? 1 : 0),
  }
}

/** Fog codes that differ between two views of the same maze, as flat `[index, code, …]` pairs; null when a full copy is cheaper. */
export function diffFog(previous: string, next: string): number[] | null {
  if (previous.length !== next.length) return null
  const changes: number[] = []
  for (let i = 0; i < next.length; i++) {
    if (previous[i] === next[i]) continue
    // Each pair costs several characters of JSON, so past an eighth of the map the whole string is smaller.
    if (changes.length >= next.length / 4) return null
    changes.push(i, Number(next[i]))
  }
  return changes
}

export function applyFog(base: string, changes: readonly number[]) {
  const cells = base.split('')
  for (let i = 0; i + 1 < changes.length; i += 2) {
    const index = changes[i]
    if (!Number.isInteger(index) || index < 0 || index >= cells.length) throw new RangeError('fog index')
    cells[index] = String(changes[i + 1])
  }
  return cells.join('')
}
