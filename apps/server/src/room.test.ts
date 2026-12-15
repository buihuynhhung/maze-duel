import { describe, expect, it } from 'vitest'
import { applyFog, countdownTicks, directionNames, fogTerrain, inputLeaseMs, neighbor, reconnectMs, tickMs, walkable } from '@maze-duel/core'
import { Room } from './room'

const start = 10_000
const go = start + countdownTicks * tickMs

function pair() {
  const room = new Room('MZ3A7D', 'easy')
  const blue = room.join('Mai', 'a')!
  const orange = room.join('An', 'b')!
  return { room, blue, orange }
}

function playing() {
  const match = pair()
  match.room.setReady('blue', true)
  match.room.setReady('orange', true)
  for (let at = start + tickMs; at <= go; at += tickMs) match.room.advance(at)
  return match
}

describe('phòng giao hữu do máy chủ điều hành', () => {
  it('chỉ mở ván khi đủ hai ghế kết nối và cả hai đã Ready', () => {
    const room = new Room('MZ3A7D', 'easy')
    room.join('Mai', 'a')
    expect(room.phase).toBe('WAITING')
    expect(room.setReady('blue', true)).toBe(false)
    room.join('An', 'b')
    expect(room.join('Khách', 'c')).toBeNull()
    expect(room.phase).toBe('READY')
    room.setReady('blue', true)
    expect(room.snapshot(start, true).layout).toBeUndefined()
    room.setReady('orange', true)
    expect(room.phase).toBe('COUNTDOWN')
    const snapshot = room.snapshot(start, true)
    expect(snapshot.layout?.size).toBe(15)
    expect(snapshot.layout).not.toHaveProperty('seed')
    expect(snapshot.seats.blue).not.toHaveProperty('token')
    room.input('blue', { seq: 1, direction: 'up', roundNumber: 1 }, start + 1)
    for (let at = start + tickMs; at <= go; at += tickMs) room.advance(at)
    expect(room.snapshot(go).round?.players.blue?.position).toEqual(snapshot.layout?.starts.blue)
  })

  it('tiêu thụ hướng đi theo tick, bỏ input cũ và xác nhận sequence', () => {
    const { room } = playing()
    const snapshot = room.snapshot(go, true)
    const maze = snapshot.layout!
    const position = maze.starts.blue
    const direction = directionNames.find((value) => walkable(maze, neighbor(position, value)))!
    room.input('blue', { seq: 20, direction, roundNumber: 2 }, go)
    room.advance(go + tickMs)
    expect(room.snapshot(go + tickMs).round?.players.blue?.position).toEqual(position)
    room.input('blue', { seq: 1, direction, roundNumber: 1 }, go + tickMs)
    room.input('blue', { seq: 2, direction: null, roundNumber: 1 }, go + tickMs)
    room.input('blue', { seq: 1, direction: 'left', roundNumber: 1 }, go + tickMs)
    room.advance(go + tickMs * 2)
    expect(room.snapshot(go).round?.players.blue?.position).toEqual(neighbor(position, direction))
    expect(room.snapshot(go).seats.blue?.ackSeq).toBe(2)
    for (let i = 3; i < 10; i++) room.advance(go + tickMs * i)
    expect(room.snapshot(go).round?.players.blue?.position).toEqual(neighbor(position, direction))
  })

  it('giữ một lần nhấn nhanh khi vòng tick trễ quá hạn input, nhưng thả hướng đang giữ', () => {
    const { room } = playing()
    const maze = room.snapshot(go, true).layout!
    const position = maze.starts.blue
    const direction = directionNames.find((value) => walkable(maze, neighbor(position, value)))!
    // A tap (press, then release) arrives; the next tick runs only after the input lease has run out.
    room.input('blue', { seq: 1, direction, roundNumber: 1 }, go)
    room.input('blue', { seq: 2, direction: null, roundNumber: 1 }, go)
    room.advance(go + inputLeaseMs + tickMs)
    const moved = neighbor(position, direction)
    expect(room.snapshot(go).round?.players.blue?.position).toEqual(moved)
    // A key held by a client that went quiet still stops after the lease: at most the one queued step.
    const next = directionNames.find((value) => walkable(maze, neighbor(moved, value)))!
    let at = go + inputLeaseMs + tickMs * 10
    room.input('blue', { seq: 3, direction: next, roundNumber: 1 }, at)
    for (const end = at + inputLeaseMs * 4; at <= end; at += tickMs) room.advance(at)
    const after = room.snapshot(at).round!.players.blue!.position
    for (let i = 0; i < 20; i++) room.advance(at += tickMs)
    expect(room.snapshot(at).round?.players.blue?.position).toEqual(after)
  })

  it('phục hồi đúng ghế, giữ nguyên ván trong thời gian chờ và chỉ tạm dừng một lần mỗi người', () => {
    const { room, blue } = playing()
    const snapshot = room.snapshot(go, true)
    room.disconnect('blue', go)
    room.advance(go + 2000)
    expect(room.phase).toBe('RECONNECTING')
    expect(room.snapshot(go + 2000).round).toEqual(snapshot.round)
    expect(room.resume('wrong-token', 'x', go + 2000)).toBeNull()
    expect(room.resume(blue.token, 'a2', go + 2000)?.session.side).toBe('blue')
    expect(room.sideFor('a')).toBeUndefined()
    expect(room.snapshot(go + 2000).resumeAt).toBe(go + 5000)
    room.advance(go + 4999)
    expect(room.phase).toBe('RECONNECTING')
    room.advance(go + 5000)
    expect(room.phase).toBe('PLAYING')
    room.disconnect('blue', go + 5100)
    room.advance(go + 5150)
    expect(room.phase).toBe('PLAYING')
    expect(room.snapshot(go + 5150).round?.tick).toBe(1)
    expect(room.snapshot(go + 5150).round?.players.blue?.position).toEqual(snapshot.layout?.starts.blue)
  })

  it('hủy ván hết hạn khi hai người mất kết nối và giữ hạn chờ ban đầu', () => {
    const { room, blue } = playing()
    room.disconnect('blue', go)
    room.disconnect('orange', go + 1000)
    const deadline = go + reconnectMs
    expect(room.snapshot(go).reconnectDeadline).toBe(deadline)
    room.advance(deadline)
    expect(room.phase).toBe('CANCELLED')
    expect(room.snapshot(deadline).round?.result).toBeNull()
    expect(room.resume(blue.token, 'a2', deadline)).toBeNull()
    expect(room.pendingReview).toBeNull()
  })

  it('phản hồi vào lại phòng sương mù theo ghế và chỉ tiếp nhận hành động đúng ván', () => {
    const room = new Room('MZ3A7D', 'normal', 'fog')
    room.join('Mai', 'a')
    room.join('An', 'b')
    room.setReady('blue', true)
    room.setReady('orange', true)
    const blue = room.snapshot(start, true, 'blue')
    const orange = room.snapshot(start, true, 'orange')
    expect(blue.layout).toBeUndefined()
    expect(orange.layout).toBeUndefined()
    expect(blue.round?.players.orange).toBeNull()
    expect(orange.round?.players.blue).toBeNull()
    expect(blue.round?.fog?.cells).not.toBe(orange.round?.fog?.cells)
    for (let at = start + tickMs; at <= go; at += tickMs) room.advance(at)
    room.action('blue', { seq: 10, roundNumber: 2, action: { kind: 'use', slot: 0 } })
    room.action('blue', { seq: 1, roundNumber: 1, action: { kind: 'use', slot: 0 } })
    room.advance(go + tickMs)
    room.action('blue', { seq: 1, roundNumber: 1, action: { kind: 'use', slot: 0 } })
    room.advance(go + 2 * tickMs)
    expect(room.snapshot(go, false, 'blue').round?.events.map((event) => event.kind)).toEqual(['empty'])
    expect(room.snapshot(go, false, 'orange').round?.events).toEqual([])
  })
})

describe('sương mù gửi theo phần thay đổi', () => {
  it('chỉ gửi các ô đổi, giữ phiên bản khi không đổi và cho bản đầy đủ khi cần đồng bộ', () => {
    const room = new Room('MZ3A7D', 'normal', 'fog')
    room.join('Mai', 'a')
    room.join('An', 'b')
    room.setReady('blue', true)
    room.setReady('orange', true)
    for (let at = start + tickMs; at <= go; at += tickMs) room.advance(at)
    const first = room.snapshot(go, false, 'blue', 'delta').round!.fog!
    expect(first.cells).toBeDefined()
    expect(room.snapshot(go, false, 'blue', 'delta').round!.fog).toEqual({ size: first.size, version: first.version })

    const position = room.snapshot(go, false, 'blue').round!.own.position
    const terrain = fogTerrain({ size: first.size, cells: first.cells! })
    const direction = directionNames.find((value) => walkable(terrain, neighbor(position, value)))!
    room.input('blue', { seq: 1, direction, roundNumber: 1 }, go)
    room.advance(go + tickMs)
    room.input('blue', { seq: 2, direction: null, roundNumber: 1 }, go + tickMs)
    room.advance(go + tickMs * 2)
    const moved = room.snapshot(go + tickMs * 2, false, 'blue', 'delta').round!
    expect(moved.own.position).toEqual(neighbor(position, direction))
    const patch = moved.fog!
    expect(patch.cells).toBeUndefined()
    expect(patch.from).toBe(first.version)
    expect(patch.version).toBe(first.version + 1)
    expect(patch.changes!.length).toBeGreaterThan(0)
    expect(patch.changes!.length).toBeLessThan(first.cells!.length / 4)

    const full = room.snapshot(go + tickMs * 2, true, 'blue').round!.fog!
    expect(full.version).toBe(patch.version)
    expect(applyFog(first.cells!, patch.changes!)).toBe(full.cells)
    // The other player's copy is tracked on its own.
    expect(room.snapshot(go + tickMs * 2, false, 'orange', 'delta').round!.fog!.cells).toBeDefined()
  })
})

describe('thời gian nhàn rỗi của phòng giao hữu', () => {
  it('tính từ lần cuối người chơi thao tác, không tính lúc đang thi đấu', () => {
    const room = new Room('MZ3A7D', 'easy')
    expect(room.idleFor(start)).toBe(0)
    room.touch(start)
    room.join('Mai', 'a')
    expect(room.idleFor(start + 60_000)).toBe(60_000)
    room.join('An', 'b')
    room.setReady('blue', true, start + 60_000)
    expect(room.idleFor(start + 90_000)).toBe(30_000)
    room.setReady('orange', true, start + 90_000)
    const begin = start + 90_000
    for (let at = begin + tickMs; at <= begin + countdownTicks * tickMs + 600_000; at += 1000) room.advance(at)
    expect(room.idleFor(begin + countdownTicks * tickMs + 600_000)).toBe(0)
  })
})

describe('kết quả giao hữu cho lịch sử', () => {
  it('báo một lần mỗi ván đã xong, kèm tài khoản nếu người chơi đăng nhập', () => {
    const room = new Room('MZ3A7D', 'easy')
    room.join('Mai', 'a', 'acc-mai')
    room.join('Khách', 'b')
    room.setReady('blue', true)
    room.setReady('orange', true)
    expect(room.pendingFriendly).toBeNull()
    let at = start
    while (!room.pendingFriendly && at < start + 200_000) room.advance(at += tickMs)
    const game = room.pendingFriendly!
    expect(game).toMatchObject({ number: 1, difficulty: 'easy', mode: 'full',
      seats: { blue: { name: 'Mai', accountId: 'acc-mai' }, orange: { name: 'Khách', accountId: null } } })
    expect(game.result.reason).toBe('tie')
    room.markFriendlyLogged(1)
    expect(room.pendingFriendly).toBeNull()
  })
})
