import { describe, expect, it } from 'vitest'
import { botAction, createBot } from './bot'
import { generateTacticalMaze } from './tactical-map'
import { canPlaceTrap, createTactics } from './tactics'
import type { Inventory } from './tactics'
import {
  directionNames, generateMaze, gridBeforeExit, neighbor, optimalRoute, samePoint, shortestPath, walkable,
} from './maze'
import type { Difficulty, Direction, Point } from './maze'
import {
  advanceRound, countdownTicks, createRound, keyCount, moveTicks, remainingKeys, resultOnTimeout,
  secondsRemaining, startRound,
} from './round'
import type { Round } from './round'

const maze = generateMaze('easy', 17)
const directionTo = (from: Point, to: Point) =>
  directionNames.find((direction) => samePoint(neighbor(from, direction), to))!

function playing(hasOpponent = true, duration = 180) {
  let state = startRound(createRound(maze, hasOpponent, duration))
  for (let i = 0; i < countdownTicks; i++) state = advanceRound(state, { blue: 'up' })
  return state
}

function move(round: Round, direction: Direction) {
  let state = advanceRound(round, { blue: direction })
  for (let i = 1; i < moveTicks; i++) state = advanceRound(state)
  return state
}

function follow(round: Round, path: Point[]) {
  return path.slice(1).reduce((state, next) => move(state, directionTo(state.players.blue.position, next)), round)
}

describe('luật ván luyện tập', () => {
  it('khóa input khi chờ và đếm ngược rồi bắt đầu với đủ 180 giây', () => {
    const waiting = createRound(maze, false)
    expect(advanceRound(waiting, { blue: 'right' })).toBe(waiting)
    let round = startRound(waiting)
    expect(secondsRemaining(round)).toBe(3)
    for (let i = 1; i < countdownTicks; i++) round = advanceRound(round, { blue: 'right' })
    expect(round.phase).toBe('COUNTDOWN')
    round = advanceRound(round, { blue: 'right' })
    expect(round.phase).toBe('PLAYING')
    expect(round.players.blue.position).toEqual(maze.starts.blue)
    expect(secondsRemaining(round)).toBe(180)
    expect(startRound(round)).toBe(round)
  })

  it('chặn tường và giữ giới hạn tốc độ khi input đến mỗi tick', () => {
    let round = playing()
    expect(move(round, 'left').players.blue.position).toEqual(maze.starts.blue)
    const corridor = directionNames.find((dir) => walkable(maze, neighbor(maze.starts.blue, dir)))!
    round = advanceRound(round, { blue: corridor })
    const position = round.players.blue.position
    expect(position).toEqual(neighbor(maze.starts.blue, corridor))
    expect(advanceRound(round, { blue: corridor }).players.blue.position).toEqual(position)
    expect(round.players.blue.nextMoveTick - round.tick).toBe(moveTicks)
  })

  it('cho hai người đứng cùng ô', () => {
    const round = playing()
    const direction = directionNames.find((dir) => walkable(maze, neighbor(maze.starts.blue, dir)))!
    const occupied = neighbor(maze.starts.blue, direction)
    const shared = { ...round, players: { ...round.players, orange: { ...round.players.orange, position: occupied } } }
    const next = advanceRound(shared, { blue: direction })
    expect(next.players.blue.position).toEqual(next.players.orange.position)
  })

  it('chặn cổng lúc thiếu chìa và bỏ qua chìa khóa đối thủ', () => {
    const round = playing()
    const first = follow(round, shortestPath(gridBeforeExit(maze), maze.starts.blue, maze.keys.orange[0]))
    expect(first.players.blue.position).toEqual(maze.keys.orange[0])
    const selected = directionNames.find((direction) => walkable(maze, neighbor(maze.exit, direction)))!
    const adj = neighbor(maze.exit, selected)
    const nearGate = { ...round, players: { ...round.players, blue: { ...round.players.blue, position: adj } } }
    expect(move(nearGate, directionTo(adj, maze.exit)).players.blue.position).toEqual(adj)
    const nearEnemyKey = directionNames.map((dir) => neighbor(maze.keys.orange[0], dir)).find((p) => walkable(maze, p))!
    const nearKey = { ...round, players: { ...round.players, blue: { ...round.players.blue, position: nearEnemyKey } } }
    expect(move(nearKey, directionTo(nearEnemyKey, maze.keys.orange[0])).players.blue.keys).toBe(0)
  })

  it('hoàn thành solo khi lấy đủ ba chìa và bước vào cổng', () => {
    let round = playing(false)
    while (keyCount(round.players.blue) < 3) {
      const { blue } = round.players
      const route = optimalRoute(maze, blue.position, remainingKeys(maze, 'blue', blue))
      round = follow(round, shortestPath(gridBeforeExit(maze), blue.position, route.next))
    }
    expect(round.phase).toBe('PLAYING')
    round = follow(round, shortestPath(maze, round.players.blue.position, maze.exit))
    expect(round.result).toEqual({ winner: 'blue', reason: 'exit' })
    expect(advanceRound(round, { blue: 'down' })).toBe(round)
  })

  it('tính hòa khi cả hai vào cổng ở cùng tick', () => {
    const round = playing()
    const adj = directionNames.map((dir) => neighbor(maze.exit, dir)).filter((p) => walkable(maze, p))
    const next = advanceRound({
      ...round,
      players: {
        blue: { ...round.players.blue, keys: 7, position: adj[0] },
        orange: { ...round.players.orange, keys: 7, position: adj[1] },
      },
    }, { blue: directionTo(adj[0], maze.exit), orange: directionTo(adj[1], maze.exit) })
    expect(next.result).toEqual({ winner: null, reason: 'same-tick' })
  })

  it('xử lý hết giờ trong solo và xếp hạng theo đúng thứ tự trong đấu bot', () => {
    let solo = playing(false, 1)
    for (let i = 0; i < solo.durationTicks; i++) solo = advanceRound(solo)
    expect(solo.result).toEqual({ winner: null, reason: 'time' })

    const round = playing()
    const { blue, orange } = round.players
    expect(resultOnTimeout(round)).toEqual({ winner: null, reason: 'tie' })
    expect(resultOnTimeout({ ...round, players: { blue, orange: { ...orange, keys: 1 } } }))
      .toEqual({ winner: 'orange', reason: 'keys' })
    expect(resultOnTimeout({ ...round, players: { blue: { ...blue, keys: 7, position: maze.exit }, orange: { ...orange, keys: 7 } } }))
      .toEqual({ winner: 'blue', reason: 'distance' })
    expect(resultOnTimeout({ ...round, players: { blue: { ...blue, keys: 7, lastKeyTick: 4 }, orange: { ...orange, keys: 7, lastKeyTick: 3 } } }))
      .toEqual({ winner: 'orange', reason: 'last-key' })
  })

  it.each(['easy', 'normal', 'hard'] as Difficulty[])('bot %s hoàn thành tuyến đi', (difficulty) => {
    for (const seed of [0, 8, 213]) {
      const bot = createBot(difficulty)
      let round = startRound(createRound(generateMaze(difficulty, seed), true))
      while (round.phase !== 'ROUND_END') round = advanceRound(round, { orange: bot(round) })
      expect(round.result).toEqual({ winner: 'orange', reason: 'exit' })
    }
  })

  it.each(['easy', 'normal', 'hard'] as Difficulty[])('bot %s trong sương mù chỉ dùng ô đã thấy nhưng vẫn về đích', (difficulty) => {
    for (const seed of [0, 8, 213, 4242, 90001]) {
      const maze = generateMaze(difficulty, seed)
      const full = createBot(difficulty)
      const fog = createBot(difficulty, 'fog')
      let clear = startRound(createRound(maze, true, 600))
      while (clear.phase !== 'ROUND_END') clear = advanceRound(clear, { orange: full(clear) })
      let blind = startRound(createRound(maze, true, 600))
      while (blind.phase !== 'ROUND_END') blind = advanceRound(blind, { orange: fog(blind) })
      expect(blind.result).toEqual({ winner: 'orange', reason: 'exit' })
      // Without sight of the board it cannot beat the route of a bot that sees everything.
      expect(blind.tick).toBeGreaterThanOrEqual(clear.tick)
    }
  })
})

describe('bot dùng vật phẩm', () => {
  const tactical = (seed: number) => {
    const { maze: board, layout } = generateTacticalMaze('normal', seed)
    let round = startRound(createRound(board, true, 600, createTactics(layout)))
    while (round.phase === 'COUNTDOWN') round = advanceRound(round)
    return round
  }
  const holding = (round: Round, slots: Inventory, patch: Partial<Round['players']['orange']> = {}): Round => ({
    ...round,
    players: { ...round.players, orange: { ...round.players.orange, ...patch } },
    tactics: { ...round.tactics!, players: { ...round.tactics!.players, orange: { ...round.tactics!.players.orange, slots } } },
  })

  it('giữ tăng tốc cho đoạn dài, Dễ thì dùng ngay', () => {
    const round = tactical(5)
    expect(botAction(holding(round, ['speed', null]), 'normal')).toEqual({ kind: 'use', slot: 0 })
    const exit = round.maze.exit
    const near = directionNames.map((direction) => neighbor(exit, direction)).find((p) => walkable(round.maze, p))!
    const finishing = holding(round, ['speed', null], { position: near, keys: 7 })
    expect(botAction(finishing, 'normal')).toBeUndefined()
    expect(botAction(finishing, 'easy')).toEqual({ kind: 'use', slot: 0 })
  })

  it('bật khiên khi bẫy của đối thủ ở gần', () => {
    const round = holding(tactical(5), [null, 'shield'])
    expect(botAction(round, 'hard')).toBeUndefined()
    const trapped: Round = { ...round, tactics: { ...round.tactics!, traps: [
      { owner: 'blue', position: round.players.orange.position, expiresAt: round.tick + 500 },
    ] } }
    expect(botAction(trapped, 'hard')).toEqual({ kind: 'use', slot: 1 })
  })

  it('đặt bẫy trên đường đối thủ sắp đi, không đặt ở chỗ không ai qua', () => {
    for (const seed of [5, 19, 77]) {
      const round = tactical(seed)
      const { blue } = round.players
      const left = remainingKeys(round.maze, 'blue', blue)
      const way = shortestPath(gridBeforeExit(round.maze), blue.position, optimalRoute(round.maze, blue.position, left).next)
      const ahead = way.slice(2).find((p) => canPlaceTrap(round.maze, round.tactics!, p))!
      expect(botAction(holding(round, ['trap', null], { position: ahead }), 'normal')).toEqual({ kind: 'use', slot: 0 })
      expect(botAction(holding(round, ['trap', null]), 'normal')).toBeUndefined()
    }
  })

  it('trận đủ vật phẩm: bot vẫn về đích và có dùng vật phẩm', () => {
    let used = 0
    for (const seed of [2, 9, 31, 404, 5150]) {
      for (const mode of ['full', 'fog'] as const) {
        const bot = createBot('hard', mode)
        let round = tactical(seed)
        while (round.phase !== 'ROUND_END') {
          round = advanceRound(round, { orange: bot(round) }, { orange: botAction(round, 'hard', mode) })
        }
        expect(round.result).toEqual({ winner: 'orange', reason: 'exit' })
        used += round.tactics!.events.orange.filter((event) => event.kind === 'used').length
      }
    }
    expect(used).toBeGreaterThan(5)
  })
})
