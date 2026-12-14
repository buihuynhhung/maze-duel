import { describe, expect, it } from 'vitest'
import { directionNames, neighbor, samePoint, sizes, walkable } from './maze'
import type { Difficulty, Point, Side } from './maze'
import { advanceRound, createRound, defaultSeconds, moveTicks } from './round'
import type { Round } from './round'
import { cellIndex, generateTacticalMaze, validateTacticalMap } from './tactical-map'
import type { ItemKind } from './tactical-map'
import { canCloseDoor, createTactics, doorPositions, movementRate } from './tactics'
import type { Inventory } from './tactics'
import { applyFog, diffFog, fogTerrain, projectRound, remember } from './visibility'

const { maze, layout } = generateTacticalMaze('easy', 17)
const game = (): Round => ({ ...createRound(maze, true, defaultSeconds, createTactics(layout)), phase: 'PLAYING' })
const directionTo = (from: Point, to: Point) => directionNames.find((value) => samePoint(neighbor(from, value), to))!
const arrival = (position: Point) => {
  const from = directionNames.map((direction) => neighbor(position, direction)).find((p) => walkable(maze, p))!
  return { from, direction: directionTo(from, position) }
}
const at = (round: Round, side: Side, position: Point): Round => ({
  ...round, players: { ...round.players, [side]: { ...round.players[side], position, nextMoveTick: 0 } },
})
const holding = (round: Round, side: Side, slots: Inventory): Round => {
  const tactics = round.tactics!
  return { ...round, tactics: { ...tactics, players: { ...tactics.players, [side]: { ...tactics.players[side], slots } } } }
}
const use = (round: Round, side: Side, slot: 0 | 1 = 0) =>
  advanceRound(round, {}, { [side]: { kind: 'use', slot } })
const target = (kind: ItemKind) => layout.pickups.find((item) => item.kind === kind)!.position
function collect(round: Round, side: Side, position: Point) {
  const { from, direction } = arrival(position)
  return advanceRound(at(round, side, from), { [side]: direction })
}

describe('vật phẩm và cửa chiến thuật', () => {
  it.each(Object.keys(sizes) as Difficulty[])('bố trí cân bằng ở %s trên 100 seed', (difficulty) => {
    for (let i = 0; i < 100; i++) {
      const board = generateTacticalMaze(difficulty, Math.imul(i, 0x9e3779b9))
      expect(validateTacticalMap(board.maze, board.layout)).toBe(true)
      expect(board.layout.pickups).toHaveLength(8)
      expect(board.layout.doors).toHaveLength(2)
    }
  })

  it('nhặt tối đa hai ô, dùng một lần và áp dụng hồi chung', () => {
    let round = collect(game(), 'blue', target('radar'))
    round = collect(round, 'blue', target('speed'))
    round = collect(round, 'blue', target('shield'))
    expect(round.tactics?.players.blue.slots).toEqual(['radar', 'speed'])
    expect(round.tactics?.pickups.some((item) => samePoint(item.position, target('shield')))).toBe(true)

    round = use(round, 'blue')
    const radarUntil = round.tactics!.players.blue.effects.radar
    expect(radarUntil - round.tick).toBe(80)
    expect(round.tactics?.players.blue.slots).toEqual([null, 'speed'])
    round = use(round, 'blue', 1)
    expect(round.tactics?.players.blue.slots[1]).toBe('speed')
    expect(round.tactics?.events.blue.at(-1)?.kind).toBe('cooldown')
    round = use({ ...round, tick: round.tactics!.players.blue.cooldownUntil - 1 }, 'blue', 1)
    expect(round.tactics?.players.blue.slots).toEqual([null, null])
    expect(round.tactics!.players.blue.effects.speed - round.tick).toBe(60)
  })

  it('tăng đúng tốc độ theo tick, làm mới thay vì cộng dồn', () => {
    const start = holding(game(), 'blue', ['speed', 'speed'])
    const step = directionNames.find((direction) => walkable(maze, neighbor(maze.starts.blue, direction)))!
    const first = advanceRound(start, { blue: step }, { blue: { kind: 'use', slot: 0 } })
    expect(movementRate(first.tactics, 'blue', first.tick)).toBeCloseTo(1.4)
    expect(first.players.blue.nextMoveTick - first.tick).toBeCloseTo(moveTicks / 1.4)
    const second = use({ ...first, tick: first.tactics!.players.blue.cooldownUntil }, 'blue', 1)
    expect(movementRate(second.tactics, 'blue', second.tick)).toBeCloseTo(1.4)
    expect(movementRate(second.tactics, 'blue', second.tick + 60)).toBe(1)
  })

  it('mọi thay đổi tốc độ áp dụng ngay cho bước đang đi, cả lúc bắt đầu lẫn lúc hết', () => {
    const step = directionNames.find((direction) => walkable(maze, neighbor(maze.starts.blue, direction)))!
    const walking = advanceRound(holding(game(), 'blue', ['speed', null]), { blue: step })
    expect(walking.players.blue.nextMoveTick - walking.tick).toBe(moveTicks)
    const boosted = use(walking, 'blue')
    expect(boosted.players.blue.nextMoveTick - boosted.tick).toBeCloseTo((moveTicks - 1) / 1.4)
    const expiry = boosted.tactics!.players.blue.effects.speed
    const before = { ...boosted, tick: expiry - 1, players: { ...boosted.players, blue: { ...boosted.players.blue, nextMoveTick: expiry + 2 } } }
    const ended = advanceRound(before)
    expect(ended.tick).toBe(expiry)
    expect(ended.players.blue.nextMoveTick - ended.tick).toBeCloseTo(2 * 1.4)
  })

  it('hai người cùng bước vào một vật phẩm trong một tick: bản sao thuộc nửa bản đồ của ai thì người đó nhặt', () => {
    for (const item of layout.pickups) {
      const entries = directionNames.map((direction) => neighbor(item.position, direction)).filter((p) => walkable(maze, p))
      if (entries.length < 2) continue
      let round = at(at(game(), 'blue', entries[0]), 'orange', entries[1])
      round = advanceRound(round, { blue: directionTo(entries[0], item.position), orange: directionTo(entries[1], item.position) })
      const home: Side = item.id % 2 === 0 ? 'blue' : 'orange'
      const away: Side = home === 'blue' ? 'orange' : 'blue'
      expect(round.tactics!.players[home].slots[0]).toBe(item.kind)
      expect(round.tactics!.players[away].slots).toEqual([null, null])
      expect(round.tactics!.pickups.some((entry) => entry.id === item.id)).toBe(false)
      const full = advanceRound(holding(holding(at(at(game(), 'blue', entries[0]), 'orange', entries[1]), home, ['radar', 'radar']), away, [null, null]),
        { blue: directionTo(entries[0], item.position), orange: directionTo(entries[1], item.position) })
      expect(full.tactics!.players[away].slots[0]).toBe(item.kind)
      return
    }
    throw new Error('Không có vật phẩm nào có hai lối vào trong bản đồ thử.')
  })

  it('bẫy không đặt trên mục tiêu, hết hạn sau 15 giây và làm chậm đối thủ', () => {
    let round = holding(game(), 'blue', ['trap', null])
    for (const position of [maze.starts.blue, maze.starts.orange, maze.keys.orange[0], maze.exit]) {
      round = use(at(round, 'blue', position), 'blue')
      expect(round.tactics?.traps).toHaveLength(0)
      expect(round.tactics?.players.blue.slots[0]).toBe('trap')
    }
    const position = target('radar')
    const placed = use(at(round, 'blue', position), 'blue')
    const trap = placed.tactics!.traps[0]
    expect(trap.expiresAt - placed.tick).toBe(300)
    expect(collect(placed, 'blue', position).tactics?.traps).toHaveLength(1)
    const hit = collect(placed, 'orange', position)
    expect(hit.tactics?.traps).toHaveLength(0)
    expect(hit.tactics?.players.orange.effects.slow).toBe(hit.tick + 60)
    expect(movementRate(hit.tactics, 'orange', hit.tick)).toBeCloseTo(0.65)
    expect(hit.players.orange.nextMoveTick - hit.tick).toBeCloseTo(moveTicks / 0.65)
    expect(movementRate(hit.tactics, 'orange', hit.tick + 60)).toBe(1)
    expect(advanceRound({ ...placed, tick: trap.expiresAt - 1 }).tactics?.traps).toHaveLength(0)
  })

  it('khiên chặn một bẫy trong 10 giây', () => {
    const position = target('radar')
    let round = at(holding(game(), 'blue', ['trap', null]), 'blue', position)
    round = holding(round, 'orange', ['shield', null])
    round = advanceRound(round, {}, { blue: { kind: 'use', slot: 0 }, orange: { kind: 'use', slot: 0 } })
    const expiry = round.tactics!.players.orange.effects.shield
    expect(expiry - round.tick).toBe(200)
    const protectedPlayer = collect(round, 'orange', position)
    expect(protectedPlayer.tactics?.events.orange.at(-2)?.kind).toBe('shielded')
    expect(protectedPlayer.tactics?.players.orange.effects.shield).toBe(0)
    expect(protectedPlayer.tactics?.players.orange.effects.slow).toBe(0)
    const freshTrap = { ...round.tactics!.traps[0], expiresAt: expiry + 30 }
    const late = { ...round, tick: expiry, tactics: { ...round.tactics!, traps: [freshTrap] } }
    expect(collect(late, 'orange', position).tactics?.players.orange.effects.slow).toBeGreaterThan(expiry)
  })

  it('chặn cửa có người hoặc cắt đường và tự mở cửa hợp lệ sau 5 giây', () => {
    const door = layout.doors[0]
    const room = at(game(), 'blue', door.control)
    const interact = { blue: { kind: 'switch' as const } }
    const occupied = advanceRound(at(room, 'orange', door.position), {}, interact)
    expect(doorPositions(occupied.tactics, occupied.tick)).toEqual([])
    expect(occupied.tactics?.events.blue.at(-1)?.kind).toBe('blocked')

    const closed = advanceRound(room, {}, interact)
    expect(doorPositions(closed.tactics, closed.tick)).toEqual([door.position])
    const { from, direction } = arrival(door.position)
    expect(advanceRound(at(closed, 'orange', from), { orange: direction }).players.orange.position).toEqual(from)
    expect(doorPositions(closed.tactics, closed.tick + 100)).toEqual([])
    const singleCorridor: Round = {
      ...room, hasOpponent: false,
      maze: { size: 5, seed: 0, cells: Array.from({ length: 25 }, (_, index) => index >= 10 && index <= 14 ? 1 : 0),
        starts: { blue: { x: 0, y: 2 }, orange: { x: 4, y: 2 } }, exit: { x: 4, y: 2 },
        keys: { blue: [{ x: 3, y: 2 }], orange: [] } },
      players: { ...room.players, blue: { ...room.players.blue, position: { x: 0, y: 2 } } },
    }
    expect(canCloseDoor(singleCorridor, [], { x: 2, y: 2 })).toBe(false)
  })

  it('lọc đối thủ và vị trí ngoài tầm nhìn, chỉ nhớ địa hình đã đi qua', () => {
    const seen = new Set<number>()
    const start = holding(game(), 'blue', ['radar', null])
    remember(start, 'blue', seen)
    const before = projectRound(start, 'blue', 'fog', seen)
    expect(before.players.orange).toBeNull()
    expect(before.field.starts.orange).toBeUndefined()
    expect(before.fog?.cells[cellIndex(maze.starts.orange, maze.size)]).toBe('0')

    const lit = use(start, 'blue')
    expect(projectRound(lit, 'blue', 'fog', seen).players.orange?.position).toEqual(maze.starts.orange)
    expect(projectRound(lit, 'orange', 'fog', new Set()).players.blue).toBeNull()
    const now = at({ ...lit, tick: lit.tactics!.players.blue.effects.radar }, 'blue', { x: 7, y: 11 })
    remember(now, 'blue', seen)
    const expired = projectRound(now, 'blue', 'fog', seen)
    expect(expired.players.orange).toBeNull()
    expect(expired.fog?.cells[cellIndex(maze.starts.blue, maze.size)]).toBe('2')
    expect(fogTerrain(expired.fog!).cells[cellIndex(maze.starts.orange, maze.size)]).toBe(-1)
    expect(expired.own.position).toEqual(now.players.blue.position)
  })

  it('mã hóa phần sương mù thay đổi và từ chối khi bản đầy đủ rẻ hơn', () => {
    const before = '0000133344'.repeat(4)
    const after = '0001133443' + '0000133344'.repeat(3)
    const changes = diffFog(before, after)!
    expect(changes).toEqual([3, 1, 7, 4, 9, 3])
    expect(applyFog(before, changes)).toBe(after)
    expect(diffFog(before, before)).toEqual([])
    expect(diffFog(before, '4'.repeat(40))).toBeNull()
    expect(diffFog(before, '000')).toBeNull()
    expect(() => applyFog(before, [40, 1])).toThrow(RangeError)
  })
})
