import type { Direction } from '@maze-duel/core'

export const keyboardDirections: Partial<Record<string, Direction>> = {
  KeyW: 'up', ArrowUp: 'up', KeyA: 'left', ArrowLeft: 'left',
  KeyS: 'down', ArrowDown: 'down', KeyD: 'right', ArrowRight: 'right',
}
