import {
  ArrowLeft, ArrowRight, Check, CircleHelp, Copy, DoorOpen, Gamepad2, KeyRound, Link, LogOut,
  Plus, Timer, Trophy, UserRound, Wifi, WifiOff, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { roomCodePattern, secondsRemaining, sizes, tickMs } from '@maze-duel/core'
import type { BoardState, Difficulty, RoomSnapshot, Seat, Session, Side, ViewMode } from '@maze-duel/core'
import { FriendlyLeaderboard } from './FriendlyRecords'
import { Controls, MazeBoard } from './MazeBoard'
import { BoardLegend } from './items'
import { AudioControls, TacticalPanel } from './TacticalPanel'
import { useFriendly } from './useFriendly'
import { useGameAudio } from './useGameAudio'
import { difficultyOrder, vi } from './vi'

type Game = ReturnType<typeof useFriendly>

function Connection({ connected, pending, ping }: { connected: boolean; pending: boolean; ping: number | null }) {
  const Icon = connected ? Wifi : WifiOff
  return (
    <span className={`connection-chip${connected ? ' connected' : ''}`}>
      <Icon size={15} /> {connected ? 'Đã kết nối' : pending ? 'Đang kết nối lại' : 'Đang mở kết nối'}
      {connected && ping !== null && <small>{ping} ms</small>}
    </span>
  )
}

function EntryForm({ requestedCode, game }: { requestedCode: string; game: Game }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState(requestedCode)
  const [difficulty, setDifficulty] = useState<Difficulty>('easy')
  const [mode, setMode] = useState<ViewMode>('full')
  const canSubmit = game.online && !game.busy && name.trim().length > 0
  useEffect(() => setCode(requestedCode), [requestedCode])
  return (
    <>
      <p className="friendly-intro">Tạo mã phòng để mời đồng nghiệp, hoặc nhập mã được chia sẻ để đua 1vs1.</p>
      <label className="friendly-name friendly-field">Tên hiển thị
        <input value={name} maxLength={24} autoComplete="nickname" placeholder="Nhập tên của bạn"
          onChange={(event) => setName(event.currentTarget.value)} />
      </label>
      <div className="friendly-entry-grid">
        <form className="surface friendly-entry" onSubmit={(event) => { event.preventDefault(); void game.create(name.trim(), difficulty, mode) }}>
          <span className="friendly-entry-icon"><Plus size={23} /></span>
          <h2>Tạo phòng</h2>
          <p>Chọn độ khó và gửi mã phòng cho đối thủ.</p>
          <label className="friendly-field">Độ khó
            <select value={difficulty} onChange={(event) => {
              const selected = difficultyOrder.find((level) => level === event.currentTarget.value)
              if (selected) setDifficulty(selected)
            }}>
              {difficultyOrder.map((level) => (
                <option key={level} value={level}>{vi.difficulty[level].name} · {sizes[level]} × {sizes[level]}</option>
              ))}
            </select>
          </label>
          <label className="friendly-field">Tầm nhìn
            <select value={mode} onChange={(event) => setMode(event.currentTarget.value === 'fog' ? 'fog' : 'full')}>
              <option value="full">Toàn bản đồ</option>
              <option value="fog">Sương mù chiến trường</option>
            </select>
          </label>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>Tạo phòng mới <ArrowRight size={17} /></button>
        </form>
        <form className="surface friendly-entry join-entry" onSubmit={(event) => { event.preventDefault(); void game.join(name.trim(), code) }}>
          <span className="friendly-entry-icon"><Link size={23} /></span>
          <h2>Vào phòng</h2>
          <p>Dùng mã sáu ký tự để vào phòng giao hữu.</p>
          <label className="friendly-field">Mã phòng
            <input className="room-input" value={code} maxLength={6} autoComplete="off" spellCheck={false} placeholder="VD: K7MD2X"
              onChange={(event) => setCode(event.currentTarget.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))} />
          </label>
          <button type="submit" className="btn btn-outline" disabled={!canSubmit || !roomCodePattern.test(code)}>Tham gia phòng <ArrowRight size={17} /></button>
        </form>
      </div>
      <p className="room-caption">Đăng nhập trước khi tạo hoặc vào phòng để ván được ghi vào lịch sử và bảng xếp hạng.</p>
      <FriendlyLeaderboard />
    </>
  )
}

function SeatCard({ seat, side, isMine, frame, lobby }: {
  seat: Seat | null
  side: Side
  isMine: boolean
  frame?: RoomSnapshot['round']
  lobby?: boolean
}) {
  const count = frame?.keyCounts[side]
  const status = !seat ? 'Đang chờ người chơi' : !seat.connected ? 'Mất kết nối' : seat.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'
  return (
    <div className={`player-card side-${side}${lobby ? ' lobby-seat' : ''}`}>
      <div className="avatar"><UserRound size={20} /></div>
      <div className="seat-info">
        <strong>{seat?.name ?? (side === 'blue' ? 'Ghế xanh' : 'Ghế cam')}{isMine && <small> · Bạn</small>}</strong>
        {count !== undefined ? (
          <div className="player-keys" aria-label={`${seat?.name ?? side} có ${count}/3 chìa khóa`}>
            {[0, 1, 2].map((i) => <KeyRound key={i} size={15} className={i < count ? 'collected' : ''} />)}
            <span>{count}/3</span>
          </div>
        ) : (
          <small className={seat?.connected && seat.ready ? 'seat-ready' : undefined}>{status}</small>
        )}
        {frame && seat && !seat.connected && <small className="seat-offline">Mất kết nối</small>}
      </div>
    </div>
  )
}

function RoomActions({ game, room, session, back }: { game: Game; room: RoomSnapshot; session: Session; back: string }) {
  const [copied, setCopied] = useState(false)
  const copyLabel = useRef<HTMLElement>(null)
  const mine = room.seats[session.side]
  const bothConnected = room.seats.blue?.connected && room.seats.orange?.connected
  const terminal = room.phase === 'ROUND_END' || room.phase === 'CANCELLED'
  const canReady = room.phase === 'READY' || terminal
  const official = room.official
  const finished = official?.status === 'complete' || official?.status === 'review'
  const [stamp, setStamp] = useState(Date.now)
  useEffect(() => {
    if (!official?.nextGameAt) return
    setStamp(Date.now())
    const tick = window.setInterval(() => setStamp(Date.now()), 250)
    return () => window.clearInterval(tick)
  }, [official?.nextGameAt])
  const rest = Math.max(0, Math.ceil(((official?.nextGameAt ?? 0) - stamp - game.clockOffset.current) / 1000))
  async function copyInvite() {
    const invite = new URL(window.location.href)
    invite.hash = `/giao-huu?phong=${room.code}`
    try {
      await navigator.clipboard.writeText(invite.toString())
      setCopied(true)
    } catch {
      const selection = window.getSelection()
      if (!copyLabel.current || !selection) return
      const range = document.createRange()
      range.selectNodeContents(copyLabel.current)
      selection.removeAllRanges()
      selection.addRange(range)
    }
  }
  return (
    <section className="surface practice-panel friendly-room-actions" aria-label="Thông tin phòng">
      <h2><Gamepad2 size={20} /> {official ? `Trận chính thức · BO${official.bestOf}` : 'Phòng giao hữu'}</h2>
      {official ? <div className="series-score" aria-label="Tỷ số trận">
        <strong>{official.score.blue}</strong><span>–</span><strong>{official.score.orange}</strong>
        <span>{official.games} ván · {official.draws} hòa</span>
      </div> : <div className="room-code-panel">
        <div><span>MÃ PHÒNG</span><strong data-testid="room-code" ref={copyLabel}>{room.code}</strong></div>
        <button type="button" className="icon-button" aria-label="Sao chép liên kết mời" title="Sao chép liên kết mời"
          onClick={() => void copyInvite()}>{copied ? <Check size={17} /> : <Copy size={17} />}</button>
      </div>}
      <p className="room-caption" role="status">{copied ? 'Đã sao chép liên kết mời.' : `${vi.difficulty[room.difficulty].name} · ${sizes[room.difficulty]} × ${sizes[room.difficulty]} · ${room.mode === 'fog' ? 'Sương mù' : 'Toàn bản đồ'}`}</p>
      {rest > 0 && <p className="round-break" role="status">Nghỉ giữa ván · {rest} giây</p>}
      {official?.status === 'complete' && <p className="room-caption">Đã chốt trận · {official.winner === session.side ? 'Bạn thắng trận' :
        official.winner ? `${room.seats[official.winner]?.name ?? 'Đối thủ'} thắng trận` : 'Đã có kết quả'}</p>}
      {canReady && !finished && (
        <button type="button" className={`btn ${mine?.ready ? 'btn-outline' : 'btn-primary'} play-button`}
          disabled={!game.attached || !bothConnected || game.busy || rest > 0} onClick={() => void game.ready(!mine?.ready)}>
          <Check size={17} />{mine?.ready ? 'Hủy sẵn sàng' : official && official.games > 0 ? 'Sẵn sàng ván tiếp' : terminal ? 'Sẵn sàng chơi lại' : 'Sẵn sàng'}
        </button>
      )}
      {(!bothConnected && room.phase === 'WAITING') && <p className="room-caption">{official ? 'Đang chờ đối thủ đã được xếp lịch.' : 'Chia sẻ mã phòng để mời người thứ hai.'}</p>}
      {finished && <a href={back} className="btn btn-primary play-button"><ArrowLeft size={16} /> Về sơ đồ đấu</a>}
      <button type="button" className="btn btn-outline play-button leave-room" disabled={!game.attached || game.busy}
        onClick={() => { void game.leave().then(() => { if (official) window.location.hash = back }) }}><LogOut size={16} /> {official ? 'Rời trận' : 'Rời phòng'}</button>
    </section>
  )
}

function ReconnectOverlay({ room, game }: { room: RoomSnapshot; game: Game }) {
  const [stamp, setStamp] = useState(Date.now)
  useEffect(() => {
    const handle = window.setInterval(() => setStamp(Date.now()), 125)
    return () => window.clearInterval(handle)
  }, [])
  const deadline = room.resumeAt ?? room.reconnectDeadline
  const seconds = deadline === null ? null : Math.max(0, Math.ceil((deadline - stamp - game.clockOffset.current) / 1000))
  if (game.attached && room.resumeAt !== null) {
    return <div className="countdown-overlay" role="status" aria-label="Sắp tiếp tục ván đấu"><strong>{Math.max(1, seconds ?? 3)}</strong></div>
  }
  return (
    <div className="result-overlay">
      <div className="result-card">
        <WifiOff size={28} />
        <h2>Đang kết nối lại</h2>
        <p>{game.attached ? 'Đang chờ đối thủ quay lại.' : 'Đang khôi phục ghế của bạn.'}</p>
        {seconds !== null && <strong>{seconds} giây</strong>}
      </div>
    </div>
  )
}

function OnlineResult({ room, side }: { room: RoomSnapshot; side: Side }) {
  const result = room.round?.result
  const official = room.official
  const completed = official?.status === 'complete'
  const winner = completed ? official.winner : result?.winner
  const winnerName = winner && room.seats[winner]?.name
  if (room.phase !== 'CANCELLED' && !result && !completed) return null
  const review = official?.status === 'review' ? official.review ?? 'draws' : null
  const title = review ? 'Trận chờ xử lý' : room.phase === 'CANCELLED' ? 'Ván đã hủy' :
    completed ? winner === side ? 'Bạn thắng trận!' : `${winnerName ?? 'Đối thủ'} thắng trận!` :
      !winner ? 'Ván hòa' : winner === side ? official ? 'Bạn thắng ván!' : 'Bạn chiến thắng!' :
        `${winnerName ?? 'Đối thủ'} ${official ? 'thắng ván' : 'chiến thắng'}!`
  const message = review === 'disconnect' ? 'Hết thời gian chờ kết nối lại. Ban tổ chức sẽ quyết định kết quả.' :
    review === 'draws' ? 'Đã chạm giới hạn ván hòa.' : room.phase === 'CANCELLED' ? room.cancelled === 'left' ?
      'Một người đã rời phòng.' : 'Hết thời gian chờ kết nối lại.' : result && vi.reasons[result.reason]
  return (
    <div className="result-overlay">
      {result?.winner === side && <div className="confetti" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--piece': i } as React.CSSProperties} />)}</div>}
      <div className="result-card" role="status">
        {result?.winner === side ? <Trophy className="win" size={32} /> : room.phase === 'CANCELLED' ? <X size={30} /> : <Trophy size={30} />}
        <h2>{title}</h2><p>{message}</p>
      </div>
    </div>
  )
}

function Arena({ game, room, session, board, back }: { game: Game; room: RoomSnapshot; session: Session; board: BoardState; back: string }) {
  const [help, setHelp] = useState(false)
  const round = room.round!
  const seconds = round.phase === 'COUNTDOWN' ? Math.ceil(round.durationTicks * tickMs / 1000) : secondsRemaining(round)
  const clock = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
  const result = room.phase === 'ROUND_END' || room.phase === 'CANCELLED'
  const paused = !result && (!game.attached || room.phase === 'RECONNECTING')
  const playing = game.attached && room.phase === 'PLAYING'
  useEffect(() => {
    const toggle = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && !event.repeat) setHelp((previous) => !previous)
    }
    window.addEventListener('keydown', toggle)
    return () => window.removeEventListener('keydown', toggle)
  }, [])
  return (
    <div className="practice-grid friendly-room">
      <section className="surface arena" aria-label="Bàn chơi giao hữu">
        <div className="arena-hud">
          <SeatCard seat={room.seats.blue} side="blue" isMine={session.side === 'blue'} frame={round} />
          <div className={`arena-clock${seconds <= 20 ? ' urgent' : ''}`}>
            <span><Timer size={13} /> VÁN {room.roundNumber}</span>
            <strong role="timer" aria-label="Thời gian còn lại">{clock}</strong>
          </div>
          <SeatCard seat={room.seats.orange} side="orange" isMine={session.side === 'orange'} frame={round} />
        </div>
        <div className="board-frame" data-phase={room.phase} data-round={room.roundNumber}>
          <MazeBoard key={room.roundNumber} board={board} readBoard={game.readBoard} side={session.side} />
          {paused && <ReconnectOverlay room={room} game={game} />}
          {room.phase === 'PAUSED' && <div className="result-overlay"><div className="result-card" role="status">
            <h2>Ban tổ chức đã tạm dừng</h2><p>Đang chờ tiếp tục ván đấu.</p>
          </div></div>}
          {!paused && room.phase === 'COUNTDOWN' && <div className="countdown-overlay" role="status" aria-label="Đếm ngược bắt đầu">
            <strong>{secondsRemaining(round)}</strong>
          </div>}
          {playing && <div className="go-flash" aria-hidden="true">ĐI!</div>}
          {result && <OnlineResult room={room} side={session.side} />}
        </div>
        <div className="arena-footer">
          <div><span className="legend-dot blue" /> {room.seats.blue?.name ?? 'Ghế xanh'}</div>
          <div><span className="legend-dot orange" /> {room.seats.orange?.name ?? 'Ghế cam'}</div>
          <div><span className="legend-dot violet" /> Cổng đích</div>
          <span className="arena-size">{board.maze.size} × {board.maze.size}</span>
        </div>
        <BoardLegend />
      </section>
      <aside className={`practice-sidebar${playing ? ' playing-sidebar' : ''}`}>
        <RoomActions game={game} room={room} session={session} back={back} />
        <section className="surface practice-panel mission">
          <h2><KeyRound size={20} /> Nhiệm vụ</h2>
          <p className="mission-status" role="status"><DoorOpen size={17} />
            {round.own.keys === 7 ? 'Cổng đã mở. Hãy về đích!' :
              `Thu chìa khóa ${session.side === 'blue' ? 'xanh' : 'cam'} (${round.keyCounts[session.side]}/3)`}
          </p>
          {round.keyCounts[session.side === 'blue' ? 'orange' : 'blue'] === 3 &&
            <p className="orange-notice" role="status">Đối thủ đã mở cổng.</p>}
          <button type="button" className="friendly-help" aria-expanded={help} onClick={() => setHelp(!help)}>
            <CircleHelp size={16} /> Điều khiển <kbd>Esc</kbd>
          </button>
          {help && <p className="friendly-help-text">Dùng WASD hoặc phím mũi tên để đi. Đi qua vật phẩm để nhặt vào ô 1 hoặc 2. Space dùng món ở ô đang chọn (phím 1/2 để đổi ô), E gạt công tắc. Đồng hồ vẫn chạy khi xem hướng dẫn.</p>}
          {playing && <Controls press={game.press} release={game.release} />}
        </section>
        <TacticalPanel key={room.roundNumber} frame={round} playing={playing} send={game.action} />
      </aside>
    </div>
  )
}

export function Friendly({ requestedCode, matchId, tournamentId }: { requestedCode: string; matchId?: string; tournamentId?: string }) {
  const game = useFriendly(requestedCode, matchId)
  const official = matchId !== undefined
  const back = official ? (tournamentId ? `#/giai-dau?giai=${encodeURIComponent(tournamentId)}` : '#/giai-dau') : '#/'
  const { session, view } = game
  const room = view?.snapshot
  const audio = useGameAudio(game.attached && (room?.phase === 'WAITING' || room?.phase === 'READY'),
    room?.round ?? null, room?.roundNumber ?? 0, session?.side ?? 'blue')

  return (
    <main className="shell practice friendly">
      <div className="practice-heading">
        <div>
          <a className="back-link" href={back}><ArrowLeft size={15} /> {official ? 'Sơ đồ đấu' : 'Trang chủ'}</a>
          <h1>{official ? 'Thi đấu chính thức' : 'Đấu giao hữu'}</h1>
        </div>
        <div className="friendly-heading-tools">
          <AudioControls audio={audio} />
          <Connection connected={session ? game.attached : game.online} pending={Boolean(session)} ping={game.ping} />
        </div>
      </div>
      {game.error && <p className="friendly-error" role="alert">{game.error}</p>}
      {!session ? official ? (
        <div className="surface friendly-connecting">{game.error ?
          <a className="btn btn-outline" href={`#/tai-khoan?ve=${encodeURIComponent(window.location.hash)}`}>Tài khoản</a> :
          <p role="status">Đang mở phòng thi đấu…</p>}</div>
      ) : <EntryForm game={game} requestedCode={requestedCode} /> : !room ?
        <p className="surface friendly-connecting" role="status">Đang khôi phục phòng {session.code}…</p> :
        room.round && view.maze ? (
          <Arena game={game} room={room} session={session} back={back} board={{ players: room.round.players, field: room.round.field, maze: view.maze }} />
        ) : (
          <div className="practice-grid friendly-room">
            <section className="surface friendly-lobby" aria-label="Phòng chờ">
              <h2>Phòng chờ</h2>
              <p role="status">{room.official?.status === 'complete' ? 'Ban tổ chức đã chốt kết quả trận.' :
                room.phase === 'WAITING' ? 'Đang chờ đối thủ.' : 'Cả hai xác nhận sẵn sàng để bắt đầu.'}</p>
              <div className="lobby-seats">
                <SeatCard seat={room.seats.blue} isMine={session.side === 'blue'} side="blue" lobby />
                <span aria-hidden="true">VS</span>
                <SeatCard seat={room.seats.orange} isMine={session.side === 'orange'} side="orange" lobby />
              </div>
            </section>
            <aside className="practice-sidebar"><RoomActions game={game} room={room} session={session} back={back} /></aside>
          </div>
        )}
    </main>
  )
}
