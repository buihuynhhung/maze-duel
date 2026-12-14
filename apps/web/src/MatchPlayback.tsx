import { ArrowLeft, Download, Maximize2, Pause, Play, Radio } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import type {
  BoardState, BroadcastFrame, ClientEvents, PublicMaze, ReplaySummary, ReplayView, ServerEvents, Side, SpectatorView,
} from '@maze-duel/core'
import { secondsRemaining } from '@maze-duel/core'
import { MazeBoard } from './MazeBoard'
import { api } from './tournament-api'
import { phaseLabels } from './tournament-ui'

const clock = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
const replayLabels = { finished: 'Hoàn tất', aborted: 'Dừng giữa ván', voided: 'Kết quả đã hủy' }
const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' })

function PlaybackBoard({ frame, layout, names, roundNumber }: {
  frame: BroadcastFrame; layout: PublicMaze; names: Record<Side, string>; roundNumber: number
}) {
  const board: BoardState = { maze: layout, field: frame.field, players: frame.players }
  const committed = useRef(board)
  const surface = useRef<HTMLElement>(null)
  const [error, setError] = useState('')
  useLayoutEffect(() => { committed.current = board }, [board])
  const read = useCallback(() => committed.current, [])
  const remaining = secondsRemaining({ phase: frame.roundPhase, tick: frame.tick, durationTicks: frame.durationTicks })
  async function fullScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await surface.current?.requestFullscreen()
    } catch { setError('Trình duyệt chưa thể mở toàn màn hình.') }
  }

  return (
    <section className="surface watch-surface" ref={surface} aria-label="Bàn đấu theo dõi" data-broadcast-phase={frame.phase} data-broadcast-tick={frame.tick}>
      <div className="watch-score">
        <strong><i className="legend-dot blue" /> {names.blue} · {frame.keyCounts.blue}/3</strong>
        <div><b>{clock(remaining)}</b><span>Ván {roundNumber} · {phaseLabels[frame.phase]}</span></div>
        <strong><i className="legend-dot orange" /> {names.orange} · {frame.keyCounts.orange}/3</strong>
        <button type="button" className="icon-button" aria-label="Toàn màn hình" onClick={() => void fullScreen()}><Maximize2 size={18} /></button>
      </div>
      {error && <p className="friendly-error" role="alert">{error}</p>}
      <div className="board-frame"><MazeBoard board={board} readBoard={read} /></div>
      {frame.result && <p className="room-caption watch-result" role="status">{frame.result.winner ?
        `${names[frame.result.winner]} thắng ván` : 'Ván hòa'}</p>}
    </section>
  )
}

type Watch = Socket<ServerEvents, ClientEvents>

export function WatchScreen({ match, tournament }: { match: string; tournament: string }) {
  const [view, setView] = useState<SpectatorView | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const channel: Watch = io({ transports: ['websocket', 'polling'], tryAllTransports: true })
    let retry = 0
    let closed = false
    let finished = false
    let round: number | null = null
    let joining = false
    // Frames are pushed by the server once they are old enough for the tournament's delay.
    function join() {
      window.clearTimeout(retry)
      if (closed || finished || joining || !channel.connected) return
      joining = true
      channel.timeout(4000).emit('watch:join', { matchId: match }, (timeout, reply) => {
        joining = false
        if (closed) return
        if (timeout) {
          retry = window.setTimeout(join, 1500)
          return
        }
        if (reply.ok) {
          round = reply.value.broadcast?.roundNumber ?? null
          setView(reply.value)
          setError('')
          return
        }
        setView(null)
        setError(reply.error)
        // Signing in or changing the bracket needs another visit; only a rate limit is worth retrying.
        if (reply.error.includes('quá nhanh')) retry = window.setTimeout(join, 2500)
        else finished = true
      })
    }
    channel.on('connect', join)
    channel.on('watch:update', (update) => {
      if (update.matchId !== match) return
      if ('broadcast' in update) {
        round = update.broadcast.roundNumber
        setView((current) => current && { ...current, broadcast: update.broadcast })
      } else if (update.roundNumber !== round) {
        // A frame for a round whose layout we never saw: ask for the whole broadcast again.
        join()
      } else {
        setView((current) => current?.broadcast ? { ...current, broadcast: { ...current.broadcast, frame: update.frame } } : current)
      }
    })
    channel.on('watch:closed', (message) => {
      finished = true
      setView(null)
      setError(message)
    })
    return () => {
      closed = true
      window.clearTimeout(retry)
      channel.removeAllListeners()
      channel.disconnect()
    }
  }, [match])

  const show = view?.broadcast
  return (
    <main className="shell tournament-shell">
      <div className="practice-heading"><div><a className="back-link" href={`#/giai-dau?giai=${tournament}`}><ArrowLeft size={15} /> Về sơ đồ</a>
        <h1>Theo dõi trận đấu</h1></div>
        {view && <span className="connection-chip connected"><Radio size={15} /> Trễ {view.delay} giây</span>}
      </div>
      {error ? <div><p className="friendly-error" role="alert">{error}</p>
        {error.includes('đăng nhập') && <a className="btn btn-outline" href={`#/tai-khoan?ve=${encodeURIComponent(window.location.hash)}`}>Đăng nhập</a>}
      </div> : show ? <PlaybackBoard key={show.roundNumber + '-' + tournament} {...show} /> :
        <p className="surface tournament-empty" role="status">Đang chờ khung hình đủ độ trễ.</p>}
    </main>
  )
}

function frameFor(replay: ReplayView, offset: number) {
  const at = replay.startedAt + offset
  let low = 0
  let high = replay.frames.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (replay.frames[middle].at <= at) low = middle + 1
    else high = middle
  }
  return replay.frames[Math.max(0, low - 1)]
}

export function ReplayScreen({ match, tournament }: { match: string; tournament: string }) {
  const [records, setRecords] = useState<ReplaySummary[] | null>(null)
  const [selected, setSelected] = useState('')
  const [view, setView] = useState<ReplayView | null>(null)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [offset, setOffset] = useState(0)
  const [speed, setSpeed] = useState(1)

  useEffect(() => {
    let active = true
    void api<ReplaySummary[]>(`/organizer/matches/${match}/replays`).then((next) => {
      if (!active) return
      setRecords(next)
      setSelected(next[0]?.id ?? '')
    }).catch((error: Error) => { if (active) setError(error.message) })
    return () => { active = false }
  }, [match])

  useEffect(() => {
    if (!selected) return
    let active = true
    setView(null)
    setPlaying(false)
    setOffset(0)
    setError('')
    void api<ReplayView>(`/organizer/replays/${selected}`).then((next) => { if (active) setView(next) })
      .catch((error: Error) => { if (active) setError(error.message) })
    return () => { active = false }
  }, [selected])

  const duration = view?.duration ?? 0
  const onAir = playing && offset < duration
  useEffect(() => {
    if (!onAir) return
    let last = performance.now()
    const step = window.setInterval(() => {
      const now = performance.now()
      const elapsed = (now - last) * speed
      last = now
      setOffset((value) => Math.min(duration, value + elapsed))
    }, 80)
    return () => window.clearInterval(step)
  }, [onAir, speed, duration])

  const frame = view && frameFor(view, offset)
  return (
    <main className="shell tournament-shell">
      <div className="practice-heading"><div><a className="back-link" href={`#/dieu-hanh?giai=${tournament}`}><ArrowLeft size={15} /> Về điều hành</a>
        <h1>Phát lại trận đấu</h1></div></div>
      {error && <p className="friendly-error" role="alert">{error}</p>}
      {records?.length === 0 && <p className="surface tournament-empty">Trận này chưa có bản phát lại.</p>}
      {records && records.length > 0 && <label className="friendly-field operation-choice">Bản phát lại
        <select value={selected} onChange={(event) => setSelected(event.currentTarget.value)}>{records.map((record) => (
          <option key={record.id} value={record.id}>Ván {record.roundNumber} · {replayLabels[record.status]} · {time.format(record.startedAt)}</option>
        ))}</select></label>}
      {view && frame && <>
        <PlaybackBoard key={view.id} layout={view.layout} names={view.names} roundNumber={view.roundNumber} frame={frame} />
        <div className="surface replay-controls">
          <button className="btn btn-primary" type="button" onClick={() => {
            if (onAir) setPlaying(false)
            else {
              if (offset >= duration) setOffset(0)
              setPlaying(true)
            }
          }}>{onAir ? <Pause size={16} /> : <Play size={16} />}{onAir ? 'Tạm dừng' : 'Phát'}</button>
          <label className="friendly-field replay-progress">Vị trí phát lại
            <input type="range" min={0} max={duration} step="any" value={offset}
              onChange={(event) => { setPlaying(false); setOffset(Number(event.currentTarget.value)) }} />
          </label>
          <span>{clock(Math.floor(offset / 1000))} / {clock(Math.ceil(duration / 1000))}</span>
          <label className="friendly-field">Tốc độ<select value={speed} onChange={(event) => setSpeed(Number(event.currentTarget.value))}>
            {[0.5, 1, 2, 4].map((value) => <option key={value} value={value}>{value}×</option>)}
          </select></label>
          <a className="btn btn-outline" href={`/api/organizer/replays/${view.id}/trace.json`} download><Download size={16} /> Dữ liệu replay</a>
        </div>
      </>}
    </main>
  )
}
