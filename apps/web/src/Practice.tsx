import {
  ArrowLeft, ArrowRight, Bot, Check, CircleHelp, DoorOpen,
  Gamepad2, KeyRound, Play, RotateCcw, Timer, Trophy, UserRound, Volume2, VolumeX, X,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { keyCount, secondsRemaining, sizes, tickMs } from '@maze-duel/core'
import type { Difficulty, Player, Round, Side } from '@maze-duel/core'
import { Controls, MazeBoard } from './MazeBoard'
import { BoardLegend, ItemGuide } from './items'
import { TacticalPanel } from './TacticalPanel'
import { usePractice } from './usePractice'
import { difficultyOrder, vi } from './vi'

function PlayerCard({ side, player, active = true }: { side: Side; player: Player; active?: boolean }) {
  const count = keyCount(player)
  const Icon = side === 'blue' ? UserRound : active ? Bot : DoorOpen
  return (
    <div className={`player-card side-${side}${active ? '' : ' solo'}`}>
      <div className="avatar"><Icon size={19} /></div>
      <div>
        <strong>{side === 'blue' ? 'Bạn' : active ? 'Bot' : 'Solo'}</strong>
        {active ? (
          <div className="player-keys" aria-label={`${side === 'blue' ? 'Bạn' : 'Bot'} có ${count}/3 chìa khóa`}>
            {[0, 1, 2].map((i) => <KeyRound key={i} size={15} className={player.keys & (1 << i) ? 'collected' : ''} />)}
            <span>{count}/3</span>
          </div>
        ) : <small>Chơi một mình</small>}
      </div>
    </div>
  )
}

function Help({ game }: { game: ReturnType<typeof usePractice> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (game.helpOpen && !element.open) element.showModal()
    if (!game.helpOpen && element.open) element.close()
  }, [game.helpOpen])
  return (
    <dialog ref={dialog} className="help-dialog" aria-labelledby="help-title"
      onCancel={(event) => { event.preventDefault(); game.showHelp(false) }}>
      <div className="dialog-title">
        <h2 id="help-title">Điều khiển & âm thanh</h2>
        <button type="button" className="icon-button" aria-label="Đóng hướng dẫn" onClick={() => game.showHelp(false)}><X size={19} /></button>
      </div>
      <p>Đi qua ba chìa khóa xanh rồi vào cổng tím ở giữa mê cung.</p>
      <div className="key-row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>hoặc</span><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd></div>
      <p>Giữ phím để di chuyển. Đi qua vật phẩm để nhặt vào ô 1 hoặc 2. Space dùng món ở ô đang chọn (phím 1/2 để đổi ô), E gạt công tắc. Esc đóng cửa sổ này. Đồng hồ vẫn chạy khi mở hướng dẫn.</p>
      <ItemGuide />
      <label className="volume-label">Âm lượng <strong>{game.volume}%</strong>
        <input type="range" min="0" max="100" value={game.volume} onChange={(event) => game.setVolume(Number(event.currentTarget.value))} />
      </label>
      <button type="button" className="btn btn-primary" onClick={() => game.showHelp(false)}>Quay lại mê cung</button>
    </dialog>
  )
}

function Result({ round, replay }: { round: Round; replay: () => void }) {
  if (!round.result) return null
  const win = round.result.winner === 'blue'
  const title = win ? round.hasOpponent ? 'Bạn chiến thắng!' : 'Đã thoát mê cung!' :
    round.result.winner === 'orange' ? 'Bot chiến thắng' : round.hasOpponent ? 'Ván hòa' : 'Hết giờ'
  return (
    <div className="result-overlay">
      {win && <div className="confetti" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--piece': i } as React.CSSProperties} />)}</div>}
      <div className="result-card" role="status">
        <Trophy className={win ? 'win' : undefined} size={34} />
        <h2>{title}</h2>
        <p>{vi.reasons[round.result.reason]}</p>
        <button type="button" className="btn btn-primary" onClick={replay}><RotateCcw size={17} /> Chơi lại</button>
      </div>
    </div>
  )
}

export function Practice({ initialDifficulty }: { initialDifficulty: Difficulty }) {
  const game = usePractice(initialDifficulty)
  const { round, difficulty } = game
  const ready = round.phase === 'WAITING'
  const playing = round.phase === 'PLAYING'
  const configuring = ready || round.phase === 'ROUND_END'
  const seconds = round.phase === 'COUNTDOWN' ? Math.ceil(round.durationTicks * tickMs / 1000) : secondsRemaining(round)
  const clock = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`

  return (
    <main className="shell practice">
      <div className="practice-heading">
        <div>
          <a className="back-link" href="#/"><ArrowLeft size={15} /> Trang chủ</a>
          <h1>Luyện tập</h1>
        </div>
        <div className="practice-tools">
          <button type="button" className="icon-button" title="Âm thanh" aria-label="Tắt âm thanh" aria-pressed={game.muted} onClick={() => game.setMuted(!game.muted)}>
            {game.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => game.showHelp(true)}><CircleHelp size={17} /> Điều khiển <kbd>Esc</kbd></button>
        </div>
      </div>
      <div className="practice-grid">
        <section className="surface arena" aria-label="Bàn chơi mê cung">
          <div className="arena-hud">
            <PlayerCard side="blue" player={round.players.blue} />
            <div className={`arena-clock${seconds <= 20 ? ' urgent' : ''}`}>
              <span><Timer size={13} /> THỜI GIAN</span>
              <strong role="timer" aria-label="Thời gian còn lại">{clock}</strong>
            </div>
            <PlayerCard side="orange" player={round.players.orange} active={round.hasOpponent} />
          </div>
          <div className="board-frame" data-phase={round.phase}>
            <MazeBoard key={round.maze.seed} board={game.board} readBoard={game.readBoard} seed={game.mode === 'full' ? round.maze.seed : undefined} />
            {round.phase === 'COUNTDOWN' && <div className="countdown-overlay" role="status"><strong>{secondsRemaining(round)}</strong></div>}
            {playing && <div className="go-flash" aria-hidden="true">ĐI!</div>}
            <Result round={round} replay={() => game.reset()} />
          </div>
          <div className="arena-footer">
            <div><span className="legend-dot blue" /> Bạn</div>
            {round.hasOpponent && <div><span className="legend-dot orange" /> Bot</div>}
            <div><span className="legend-dot violet" /> Cổng đích</div>
            <span className="arena-size">{round.maze.size} × {round.maze.size}</span>
          </div>
          <BoardLegend />
        </section>
        <aside className={`practice-sidebar${playing ? ' playing-sidebar' : ''}`}>
          <section className="surface practice-panel" aria-labelledby="settings-title">
            <h2 id="settings-title"><Gamepad2 size={20} /> Thiết lập ván</h2>
            <fieldset disabled={!configuring}>
              <legend>Chế độ</legend>
              <div className="choice-row">
                <button type="button" aria-pressed={!round.hasOpponent} onClick={() => { if (round.hasOpponent) game.reset(difficulty, false) }}><UserRound size={16} /> Solo</button>
                <button type="button" aria-pressed={round.hasOpponent} onClick={() => { if (!round.hasOpponent) game.reset(difficulty, true) }}><Bot size={18} /> Đấu với bot</button>
              </div>
            </fieldset>
            <fieldset disabled={!configuring}>
              <legend>Tầm nhìn</legend>
              <div className="choice-row">
                <button type="button" aria-pressed={game.mode === 'full'} onClick={() => { if (game.mode !== 'full') game.reset(difficulty, round.hasOpponent, 'full') }}>Toàn bản đồ</button>
                <button type="button" aria-pressed={game.mode === 'fog'} onClick={() => { if (game.mode !== 'fog') game.reset(difficulty, round.hasOpponent, 'fog') }}>Sương mù</button>
              </div>
            </fieldset>
            <fieldset disabled={!configuring}>
              <legend>Độ khó</legend>
              <div className="difficulty-picks">
                {difficultyOrder.map((value) => (
                  <button type="button" key={value} className={`tone-${value}`} aria-pressed={value === difficulty} onClick={() => { if (value !== difficulty) game.reset(value) }}>
                    <span><i /> {vi.difficulty[value].name}</span><small>{sizes[value]} × {sizes[value]}</small>
                  </button>
                ))}
              </div>
            </fieldset>
            {ready ? (
              <button type="button" className="btn btn-primary play-button" onClick={game.begin}><Play size={17} fill="currentColor" /> Bắt đầu ván <ArrowRight size={17} /></button>
            ) : (
              <button type="button" className="btn btn-outline play-button" onClick={() => game.reset()}><RotateCcw size={17} /> Mê cung mới</button>
            )}
          </section>
          <TacticalPanel key={round.maze.seed} frame={game.frame} playing={playing && !game.helpOpen} send={game.sendAction} />
          <section className="surface practice-panel mission" aria-labelledby="mission-title">
            <h2 id="mission-title"><KeyRound size={20} /> Nhiệm vụ</h2>
            <div className="mission-status" role="status">
              {round.players.blue.keys === 7 ? <Check size={17} /> : <DoorOpen size={17} />}
              <span>{round.players.blue.keys === 7 ? 'Cổng đã mở. Hãy về đích!' : `Thu thập chìa khóa xanh (${keyCount(round.players.blue)}/3)`}</span>
            </div>
            {round.hasOpponent && round.players.orange.keys === 7 && <p role="status" className="orange-notice">Bot đã mở cổng.</p>}
            <div className="key-row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>hoặc phím mũi tên</span></div>
            {playing && <Controls press={game.press} release={game.release} />}
          </section>
        </aside>
      </div>
      <Help game={game} />
    </main>
  )
}
