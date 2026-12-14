import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  advanceRound, canPlaceTrap, createBot, createRound, createTactics, defaultSeconds, fogTerrain,
  generateTacticalMaze, projectRound, remember, startRound, tickMs,
} from '@maze-duel/core'
import type { BoardState, Difficulty, Direction, Round, TacticalAction, ViewMode } from '@maze-duel/core'
import { keyboardDirections } from './keyboard'
import { useGameAudio } from './useGameAudio'

const makeRound = (difficulty: Difficulty, hasOpponent: boolean): Round => {
  const { maze, layout } = generateTacticalMaze(difficulty, crypto.getRandomValues(new Uint32Array(1))[0])
  return createRound(maze, hasOpponent, defaultSeconds, createTactics(layout))
}

function botAction(round: Round): TacticalAction | undefined {
  if (!round.hasOpponent || round.phase !== 'PLAYING' || !round.tactics) return
  const actor = round.tactics.players.orange
  if (actor.cooldownUntil > round.tick + 1) return
  const slot = actor.slots.findIndex((item) => item && (item !== 'trap' || canPlaceTrap(round.maze, round.tactics!, round.players.orange.position)))
  if (slot !== -1) return { kind: 'use', slot: slot === 0 ? 0 : 1 }
}

export function usePractice(initialDifficulty: Difficulty) {
  const [difficulty, setDifficulty] = useState(initialDifficulty)
  const [round, setRound] = useState(() => makeRound(initialDifficulty, false))
  const [helpOpen, setHelpOpen] = useState(false)
  const [mode, setMode] = useState<ViewMode>('full')
  const current = useRef(round)
  const bot = useRef(createBot(initialDifficulty))
  const controls = useRef(new Map<string, Direction>())
  const queued = useRef<Direction | undefined>(undefined)
  const blocked = useRef(false)
  const clock = useRef(0)
  const seen = useRef(new Set<number>())
  const currentMode = useRef<ViewMode>('full')
  const action = useRef<TacticalAction | undefined>(undefined)
  const frame = projectRound(round, 'blue', mode, seen.current)
  const fogSize = frame.fog?.size
  const fogCells = frame.fog?.cells
  const terrain = useMemo(() => fogSize && fogCells ? fogTerrain({ size: fogSize, cells: fogCells }) : round.maze,
    [fogSize, fogCells, round.maze])
  const board: BoardState = { maze: terrain, players: frame.players, field: frame.field }
  const committedBoard = useRef(board)
  useLayoutEffect(() => { committedBoard.current = board }, [board])
  const readBoard = useCallback(() => committedBoard.current, [])
  const audio = useGameAudio(round.phase === 'WAITING', frame, round.maze.seed, 'blue')
  const sendAction = useCallback((next: TacticalAction) => {
    if (current.current.phase === 'PLAYING' && !blocked.current) action.current ??= next
  }, [])

  function press(key: string, direction: Direction) {
    if (blocked.current || current.current.phase !== 'PLAYING' || controls.current.has(key)) return
    controls.current.set(key, direction)
    queued.current = direction
  }

  function release(key: string) {
    controls.current.delete(key)
  }

  function clearInput() {
    controls.current.clear()
    queued.current = undefined
    action.current = undefined
  }

  function showHelp(open: boolean) {
    blocked.current = open
    clearInput()
    setHelpOpen(open)
  }

  function begin() {
    const next = startRound(current.current)
    if (next === current.current) return
    clock.current = performance.now()
    current.current = next
    setRound(next)
  }

  function reset(nextDifficulty = difficulty, hasOpponent = round.hasOpponent, nextMode = mode) {
    clearInput()
    const next = makeRound(nextDifficulty, hasOpponent)
    current.current = next
    bot.current = createBot(nextDifficulty, nextMode)
    seen.current.clear()
    currentMode.current = nextMode
    if (nextMode === 'fog') remember(next, 'blue', seen.current)
    setMode(nextMode)
    setDifficulty(nextDifficulty)
    setRound(next)
  }

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.code === 'Escape' && !event.repeat && !blocked.current) {
        event.preventDefault()
        showHelp(true)
        return
      }
      const direction = keyboardDirections[event.code]
      if (!direction || blocked.current || current.current.phase !== 'PLAYING' ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof HTMLInputElement)) return
      event.preventDefault()
      if (!event.repeat) press(event.code, direction)
    }
    function keyup(event: KeyboardEvent) {
      release(event.code)
    }
    function clearOnHidden() {
      if (document.hidden) clearInput()
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', clearInput)
    document.addEventListener('visibilitychange', clearOnHidden)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', clearInput)
      document.removeEventListener('visibilitychange', clearOnHidden)
    }
  }, [])

  useEffect(() => {
    const handle = window.setInterval(() => {
      const previous = current.current
      let next = previous
      if (next.phase === 'WAITING' || next.phase === 'ROUND_END') return
      const now = performance.now()
      while (now - clock.current >= tickMs && next.phase !== 'ROUND_END') {
        clock.current += tickMs
        const direction = blocked.current ? undefined : [...controls.current.values()].at(-1) ?? queued.current
        const queuedAction = action.current
        action.current = undefined
        const advanced = advanceRound(next, { blue: direction, orange: bot.current(next) }, {
          blue: queuedAction, orange: botAction(next),
        })
        if (currentMode.current === 'fog' && next.players.blue.position !== advanced.players.blue.position) {
          remember(advanced, 'blue', seen.current)
        }
        if (next.phase === 'PLAYING' && next.tick + 1 >= next.players.blue.nextMoveTick) {
          queued.current = undefined
        }
        next = advanced
      }
      current.current = next
      if (next !== previous) setRound(next)
    }, tickMs / 2)
    return () => window.clearInterval(handle)
  }, [])

  return { round, frame, board, readBoard, sendAction, mode, difficulty, helpOpen, ...audio, showHelp, begin, reset, press, release }
}
