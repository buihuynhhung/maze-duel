import { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { applyFog, fogTerrain, inputHeartbeatMs, nextPosition, roomCodePattern, tickMs } from '@maze-duel/core'
import type {
  BoardState, BoardTerrain, ClientEvents, CommandError, Difficulty, Direction, Entry, MoveInput,
  Reply, RoomSnapshot, ServerEvents, Session, TacticalAction, ViewMode,
} from '@maze-duel/core'
import { keyboardDirections } from './keyboard'

type Channel = Socket<ServerEvents, ClientEvents>
type View = { snapshot: RoomSnapshot; maze?: BoardTerrain; receivedAt: number }
const storageKey = 'maze-duel:friendly-session'
const path = '#/giao-huu'
const errors: Record<CommandError, string> = {
  invalid: 'Kiểm tra tên hiển thị và mã phòng.',
  missing: 'Không tìm thấy phòng. Hãy kiểm tra mã hoặc tạo phòng mới.',
  full: 'Phòng đã đủ hai người.',
  session: 'Phiên giao hữu đã hết hạn. Hãy vào lại bằng mã phòng.',
  already: 'Bạn đang ở trong một phòng.',
  inactive: 'Thao tác chỉ khả dụng khi cả hai có mặt tại phòng chờ.',
  limited: 'Bạn thao tác quá nhanh. Hãy thử lại sau giây lát.',
  busy: 'Máy chủ đang đầy phòng. Hãy thử lại sau.',
  'sign-in': 'Bạn cần đăng nhập để vào trận chính thức.',
  forbidden: 'Tài khoản này không được xếp vào trận.',
  scheduled: 'Chưa đến giờ thi đấu.',
  quota: 'Mạng của bạn đang giữ quá nhiều phòng giao hữu. Hãy rời bớt phòng cũ rồi thử lại.',
}
const noResponse = 'Máy chủ chưa phản hồi. Hãy thử lại khi kết nối ổn định.'

function loadSession(code: string): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Session | null
    return session && roomCodePattern.test(session.code) && (!code || code === session.code) &&
      typeof session.token === 'string' && (session.side === 'blue' || session.side === 'orange') ? session : null
  } catch {
    return null
  }
}

function storeSession(session: Session | null, updateUrl: boolean) {
  try {
    if (session) sessionStorage.setItem(storageKey, JSON.stringify(session))
    else sessionStorage.removeItem(storageKey)
  } catch {
    // The current socket can still play if browser storage is unavailable.
  }
  if (updateUrl) window.history.replaceState(null, '', session ? `${path}?phong=${session.code}` : path)
}

export function useFriendly(requestedCode: string, matchId?: string) {
  const [session, setSession] = useState(() => matchId === undefined ? loadSession(requestedCode) : null)
  const [view, setView] = useState<View | null>(null)
  const [online, setOnline] = useState(false)
  const [attached, setAttached] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ping, setPing] = useState<number | null>(null)
  const sessionRef = useRef(session)
  const channelRef = useRef<Channel | null>(null)
  const live = useRef<View | null>(null)
  const connected = useRef(false)
  const operation = useRef(false)
  const clockOffset = useRef(0)
  const controls = useRef(new Map<string, Direction>())
  const seq = useRef(0)
  const actionSeq = useRef(0)
  const sent = useRef<MoveInput | null>(null)

  const fogCopy = useRef<{ code: string; version: number; cells: string } | null>(null)
  const syncing = useRef(false)

  const apply = useCallback((snapshot: RoomSnapshot) => {
    const previous = live.current
    if (previous?.snapshot.code === snapshot.code && previous.snapshot.revision > snapshot.revision) return
    const previousMaze = previous?.snapshot.roundNumber === snapshot.roundNumber ? previous.maze : undefined
    const fog = snapshot.round?.fog
    let maze = snapshot.layout ?? previousMaze
    if (fog) {
      const copy = fogCopy.current?.code === snapshot.code ? fogCopy.current : null
      let cells: string | undefined
      if (fog.cells !== undefined) cells = fog.cells
      else if (copy?.version === fog.version) cells = copy.cells
      else if (copy && fog.changes && copy.version === fog.from) {
        try { cells = applyFog(copy.cells, fog.changes) } catch { cells = undefined }
      }
      if (cells === undefined) {
        // A dropped update left our copy behind: keep showing it and ask for the whole map once.
        maze = previousMaze
        requestSync()
      } else {
        fogCopy.current = { code: snapshot.code, version: fog.version, cells }
        maze = previousMaze?.fog === cells ? previousMaze : fogTerrain({ size: fog.size, cells })
      }
    }
    if (previous?.snapshot.phase === 'PLAYING' && snapshot.phase !== 'PLAYING') {
      controls.current.clear()
      sent.current = null
    }
    const next = { snapshot, maze, receivedAt: performance.now() }
    live.current = next
    setView(next)
  }, [])

  function requestSync() {
    const channel = channelRef.current
    if (syncing.current || !channel?.connected) return
    syncing.current = true
    const code = sessionRef.current?.code
    channel.timeout(2000).emit('room:sync', (timeout, result) => {
      syncing.current = false
      if (!timeout && result.ok && connected.current && result.value.code === code) apply(result.value)
    })
  }

  const adopt = useCallback((entry: Entry) => {
    if (sessionRef.current?.code !== entry.session.code) live.current = null
    sessionRef.current = entry.session
    if (matchId === undefined) storeSession(entry.session, true)
    connected.current = true
    setSession(entry.session)
    setAttached(true)
    apply(entry.snapshot)
  }, [apply, matchId])

  const forget = useCallback((updateUrl: boolean) => {
    if (matchId === undefined) storeSession(null, updateUrl)
    sessionRef.current = null
    connected.current = false
    live.current = null
    sent.current = null
    controls.current.clear()
    setSession(null)
    setView(null)
    setAttached(false)
  }, [matchId])

  const sendDirection = useCallback((direction: Direction | null, heartbeat = false) => {
    const channel = channelRef.current
    const snapshot = live.current?.snapshot
    if (!connected.current || !channel?.connected || snapshot?.phase !== 'PLAYING') return
    const input = { seq: ++seq.current, roundNumber: snapshot.roundNumber, direction }
    sent.current = input
    if (heartbeat) channel.volatile.emit('game:input', input)
    else channel.emit('game:input', input)
  }, [])

  const press = useCallback((key: string, direction: Direction) => {
    if (!connected.current || live.current?.snapshot.phase !== 'PLAYING' || controls.current.has(key)) return
    controls.current.set(key, direction)
    sendDirection(direction)
  }, [sendDirection])

  const release = useCallback((key: string) => {
    if (!controls.current.delete(key)) return
    sendDirection([...controls.current.values()].at(-1) ?? null)
  }, [sendDirection])

  const action = useCallback((action: TacticalAction) => {
    const channel = channelRef.current
    const room = live.current?.snapshot
    if (!connected.current || !channel?.connected || room?.phase !== 'PLAYING') return
    channel.emit('game:action', { seq: ++actionSeq.current, roundNumber: room.roundNumber, action })
  }, [])

  const clearInput = useCallback(() => {
    if (controls.current.size === 0) return
    controls.current.clear()
    sendDirection(null)
  }, [sendDirection])

  useEffect(() => {
    const channel: Channel = io({ transports: ['websocket', 'polling'], tryAllTransports: true, autoConnect: false })
    let retry: number | undefined
    let closed = false
    let replaced = false
    channelRef.current = channel
    function measure() {
      if (!channel.connected) return
      const started = performance.now()
      const wall = Date.now()
      channel.timeout(1500).emit('clock:ping', (timeout, stamp) => {
        if (closed || timeout) return
        const elapsed = performance.now() - started
        clockOffset.current = stamp - (wall + elapsed / 2)
        setPing(Math.round(elapsed))
      })
    }
    async function restore() {
      const previous = sessionRef.current
      if ((!previous && matchId === undefined) || !channel.connected || closed || replaced) return
      const socketId = channel.id
      const again = () => { retry = window.setTimeout(restore, 1200) }
      try {
        const result: Reply<Entry> = matchId === undefined
          ? await channel.timeout(3500).emitWithAck('room:resume', { code: previous!.code, token: previous!.token })
          : await channel.timeout(3500).emitWithAck('match:enter', { matchId })
        if (closed || channel.id !== socketId || sessionRef.current !== previous) return
        if (result.ok) {
          seq.current = 0
          actionSeq.current = 0
          setError('')
          adopt(result.value)
        } else if (result.error === 'session' || result.error === 'missing' ||
          (matchId !== undefined && ['invalid', 'forbidden', 'sign-in', 'scheduled', 'inactive', 'already'].includes(result.error))) {
          forget(false)
          setError(errors[result.error])
        } else {
          setError(errors[result.error])
          again()
        }
      } catch {
        if (!closed && channel.id === socketId) again()
      }
    }
    channel.on('connect', () => {
      setOnline(true)
      measure()
      void restore()
    })
    channel.on('disconnect', (reason) => {
      window.clearTimeout(retry)
      connected.current = false
      controls.current.clear()
      sent.current = null
      setAttached(false)
      setOnline(false)
      setPing(null)
      if (reason === 'io server disconnect' && !closed) channel.connect()
    })
    channel.on('room:snapshot', (snapshot) => {
      if (connected.current && snapshot.code === sessionRef.current?.code) apply(snapshot)
    })
    channel.on('room:replaced', () => {
      replaced = matchId !== undefined
      forget(false)
      setError('Phiên này đã được mở trong một tab khác.')
    })
    channel.on('room:closed', (reason) => {
      replaced = matchId !== undefined
      forget(matchId === undefined)
      setError(reason === 'idle' ? 'Phòng đã đóng vì không có hoạt động trong 15 phút. Hãy tạo phòng mới.' :
        'Sơ đồ đã thay đổi. Hãy trở lại danh sách trận đấu.')
    })
    const pageHidden = () => channel.disconnect()
    const pageShown = (event: PageTransitionEvent) => {
      if (event.persisted) channel.connect()
    }
    window.addEventListener('pagehide', pageHidden)
    window.addEventListener('pageshow', pageShown)
    channel.connect()
    const clock = window.setInterval(measure, 3000)
    const heartbeat = window.setInterval(() => {
      const direction = [...controls.current.values()].at(-1)
      if (direction) sendDirection(direction, true)
    }, inputHeartbeatMs)
    return () => {
      closed = true
      window.clearTimeout(retry)
      window.clearInterval(clock)
      window.clearInterval(heartbeat)
      window.removeEventListener('pagehide', pageHidden)
      window.removeEventListener('pageshow', pageShown)
      channel.removeAllListeners()
      channel.disconnect()
      channelRef.current = null
      connected.current = false
      controls.current.clear()
    }
  }, [adopt, apply, forget, matchId, sendDirection])

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      const direction = keyboardDirections[event.code]
      if (!direction || !connected.current || live.current?.snapshot.phase !== 'PLAYING' ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ||
        event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
      event.preventDefault()
      if (!event.repeat) press(event.code, direction)
    }
    const keyup = (event: KeyboardEvent) => release(event.code)
    const visibility = () => { if (document.hidden) clearInput() }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', clearInput)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', clearInput)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [clearInput, press, release])

  async function command<T>(request: (channel: Channel) => Promise<Reply<T>>, receive: (value: T) => void) {
    const channel = channelRef.current
    if (!channel?.connected || operation.current) return
    operation.current = true
    setBusy(true)
    setError('')
    try {
      const result = await request(channel)
      if (channelRef.current !== channel) return
      if (result.ok) receive(result.value)
      else setError(errors[result.error])
    } catch {
      if (channelRef.current === channel) setError(noResponse)
    } finally {
      operation.current = false
      if (channelRef.current === channel) setBusy(false)
    }
  }

  const readBoard = useCallback((): BoardState | null => {
    const current = live.current
    if (!current?.maze || !current.snapshot.round) return null
    const room = current.snapshot
    const frame = current.snapshot.round
    const maze = current.maze
    const state: BoardState = { maze, field: frame.field, players: frame.players }
    const side = sessionRef.current?.side
    const pending = sent.current
    const latency = performance.now() - current.receivedAt
    if (!connected.current || room.phase !== 'PLAYING' || !side || !pending?.direction ||
      pending.roundNumber !== room.roundNumber || pending.seq <= (room.seats[side]?.ackSeq ?? 0) || latency > 200) return state
    const player = frame.own
    const expectedTick = frame.tick + Math.floor(latency / tickMs) + 1
    if (expectedTick < player.nextMoveTick) return state
    const closed = frame.field.doors.filter((door) => door.closed).map((door) => door.position)
    const position = nextPosition({ ...maze, exit: frame.field.exit }, player, pending.direction, closed)
    return { ...state, players: { ...state.players, [side]: { position } } }
  }, [])

  return {
    session, view, online, attached, busy, error, ping, clockOffset, press, release, readBoard, action,
    create: (name: string, difficulty: Difficulty, mode: ViewMode) => command(
      (channel) => channel.timeout(4000).emitWithAck('room:create', { name, difficulty, mode }), adopt),
    join: (name: string, code: string) => command(
      (channel) => channel.timeout(4000).emitWithAck('room:join', { name, code }), adopt),
    ready: (ready: boolean) => command(
      (channel) => channel.timeout(4000).emitWithAck('room:ready', { ready }), () => undefined),
    leave: () => command(
      (channel) => channel.timeout(4000).emitWithAck('room:leave'), () => forget(true)),
  }
}
