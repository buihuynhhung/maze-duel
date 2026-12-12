import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { BoardState, Direction, Side } from '@maze-duel/core'

const arrows = [
  ['up', ArrowUp, 'Lên'],
  ['left', ArrowLeft, 'Trái'],
  ['down', ArrowDown, 'Xuống'],
  ['right', ArrowRight, 'Phải'],
] as const

export function MazeBoard({ board, readBoard, side = 'blue', seed }: {
  board: BoardState
  readBoard: () => BoardState | null
  side?: Side
  seed?: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const initial = useRef(board)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let dispose: (() => void) | undefined
    let cancelled = false
    void import('./board').then(({ mountBoard }) => {
      if (cancelled || !host.current) return
      dispose = mountBoard(host.current, () => readBoard() ?? initial.current, () => {
        if (!cancelled) setStatus('ready')
      })
    }).catch(() => {
      if (!cancelled) setStatus('error')
    })
    return () => {
      cancelled = true
      dispose?.()
    }
  }, [readBoard])

  const position = board.players[side]?.position
  return (
    <div className="board-art">
      <div className="board-canvas" role="img" aria-label={`Mê cung ${board.maze.size} × ${board.maze.size}`}
        data-testid="maze" data-seed={seed} data-position={position && `${position.x},${position.y}`}
        data-renderer={status} ref={host} />
      {status !== 'ready' && <div className="canvas-message" role="status">{status === 'loading' ? 'Đang mở mê cung…' : 'Không thể hiển thị mê cung. Hãy tải lại trang.'}</div>}
    </div>
  )
}

export function Controls({ press, release }: {
  press: (key: string, direction: Direction) => void
  release: (key: string) => void
}) {
  return (
    <div className="d-pad" aria-label="Điều khiển trên màn hình">
      {arrows.map(([direction, Icon, label]) => (
        <button key={direction} type="button" className={`direction-${direction}`} aria-label={label}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.currentTarget.setPointerCapture(event.pointerId)
            press(direction, direction)
          }}
          onLostPointerCapture={() => release(direction)}
          onClick={(event) => {
            if (event.detail !== 0) return
            press(direction, direction)
            release(direction)
          }}><Icon size={17} /></button>
      ))}
    </div>
  )
}
