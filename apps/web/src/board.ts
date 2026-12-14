import { moveTicks, samePoint, tickMs, sides } from '@maze-duel/core'
import type { BoardState, BoardTerrain, Point, Side } from '@maze-duel/core'

/** Drawing units: the board is laid out on a 700 × 700 grid and scaled to the canvas's real pixels. */
const boardSize = 700
const sideColor = { blue: 0x48d4ff, orange: 0xff8b52 }
const tint = { blue: 0x123649, orange: 0x45271c }
const itemColor = { radar: 0xa88cff, speed: 0x5affc7, trap: 0xffbb6f, shield: 0x83c4ff }
type Motion = { point: Point; from: Point; to: Point; position: Point; start: number; duration: number }

const rgba = (color: number, alpha = 1) => `rgba(${color >> 16 & 255},${color >> 8 & 255},${color & 255},${alpha})`

/** The handful of shape calls the board needs, on top of a plain 2D context. */
function pen(ctx: CanvasRenderingContext2D) {
  const api = {
    fillStyle(color: number, alpha = 1) { ctx.fillStyle = rgba(color, alpha); return api },
    lineStyle(width: number, color: number, alpha = 1) {
      ctx.lineWidth = width
      ctx.strokeStyle = rgba(color, alpha)
      return api
    },
    fillCircle(x: number, y: number, r: number) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    },
    strokeCircle(x: number, y: number, r: number) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.stroke()
    },
    fillRoundedRect(x: number, y: number, w: number, h: number, r: number) {
      roundedPath(ctx, x, y, w, h, r)
      ctx.fill()
    },
    strokeRoundedRect(x: number, y: number, w: number, h: number, r: number) {
      roundedPath(ctx, x, y, w, h, r)
      ctx.stroke()
    },
    lineBetween(x1: number, y1: number, x2: number, y2: number) {
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    },
    fillTriangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) {
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.lineTo(x3, y3)
      ctx.closePath()
      ctx.fill()
    },
    strokeTriangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) {
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.lineTo(x3, y3)
      ctx.closePath()
      ctx.stroke()
    },
  }
  return api
}

const lerp = (from: number, to: number, blend: number) => from + (to - from) * blend

function paintTerrain(ctx: CanvasRenderingContext2D, map: BoardTerrain, tile: number) {
  ctx.fillStyle = '#090f1c'
  ctx.fillRect(0, 0, boardSize, boardSize)
  for (let y = 0; y < map.size; y++) {
    for (let x = 0; x < map.size; x++) {
      const i = y * map.size + x
      const cell = map.cells[i]
      const dim = map.fog?.[i] === '1' || map.fog?.[i] === '2'
      const left = x * tile
      const top = y * tile
      ctx.fillStyle = cell === -1 ? '#050913' : cell === 0 ? dim ? '#101929' : '#1b2940' : dim ? '#080d17' : '#090f1c'
      ctx.fillRect(left, top, tile + 0.3, tile + 0.3)
      if (cell === 0) {
        ctx.fillStyle = dim ? '#1a2940' : '#314561'
        ctx.fillRect(left + 1, top + 1, tile - 2, Math.max(1, tile * 0.05))
      } else if (cell === 1 && !dim) {
        ctx.fillStyle = '#182439'
        const dot = Math.max(1, tile * 0.06)
        ctx.fillRect(left + tile / 2 - dot / 2, top + tile / 2 - dot / 2, dot, dot)
      }
    }
  }
}

/** `roundRect` needs Safari 16 or Firefox 112; older browsers get the same path drawn with arcs. */
function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r)
    return
  }
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export function mountBoard(parent: HTMLElement, readRound: () => BoardState, onReady: () => void) {
  const { maze } = readRound()
  const tile = boardSize / maze.size
  const center = (p: Point) => ({ x: (p.x + 0.5) * tile, y: (p.y + 0.5) * tile })
  const motion: Partial<Record<Side, Motion>> = {}
  const baseStep = moveTicks * tickMs
  const minimumStep = tickMs * 1.5

  const canvas = document.createElement('canvas')
  canvas.width = boardSize
  canvas.height = boardSize
  parent.append(canvas)
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) {
    canvas.remove()
    throw new Error('Canvas 2D không khả dụng')
  }
  const ctx: CanvasRenderingContext2D = context
  const draw = pen(ctx)
  // Walls change only when the fog does, so they are drawn once into their own canvas and copied each frame.
  const terrain = document.createElement('canvas')
  const terrainCtx = terrain.getContext('2d', { alpha: false })!
  let lastTerrain: BoardTerrain | undefined
  let scale = 0

  function fit() {
    const ratio = Math.min(window.devicePixelRatio || 1, 3)
    const size = Math.max(1, Math.round((canvas.clientWidth || boardSize) * ratio))
    if (size === canvas.width && scale) return
    canvas.width = size
    canvas.height = size
    terrain.width = size
    terrain.height = size
    scale = size / boardSize
    lastTerrain = undefined
  }

  function paint(time: number) {
    fit()
    const round = readRound()
    if (round.maze !== lastTerrain && (round.maze.cells !== lastTerrain?.cells || round.maze.fog !== lastTerrain.fog)) {
      terrainCtx.setTransform(scale, 0, 0, scale, 0, 0)
      paintTerrain(terrainCtx, round.maze, tile)
    }
    lastTerrain = round.maze
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(terrain, 0, 0)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'miter'
    const pulse = (Math.sin(time / 430) + 1) / 2
    const { field } = round
    if (field.exit) {
      const exit = center(field.exit)
      const gate = field.exitOpen ? 0x75ffd5 : 0xb99aff
      const edge = tile * 0.64
      draw.fillStyle(gate, field.exitOpen ? 0.23 + pulse * 0.14 : 0.14)
      draw.fillRoundedRect(exit.x - tile * 0.49, exit.y - tile * 0.49, tile * 0.98, tile * 0.98, 5)
      draw.lineStyle(Math.max(1.5, tile * 0.056), gate, 0.95)
      draw.strokeRoundedRect(exit.x - edge / 2, exit.y - edge / 2, edge, edge, 4)
      draw.lineBetween(exit.x, exit.y - tile * 0.17, exit.x, exit.y + tile * 0.17)
      draw.fillStyle(gate)
      draw.fillCircle(exit.x + tile * 0.12, exit.y, tile * 0.035)
    }
    for (const side of sides) {
      const start = field.starts[side]
      if (!start) continue
      const { x, y } = center(start)
      draw.lineStyle(1.5, sideColor[side], 0.48)
      draw.strokeRoundedRect(x - tile * 0.36, y - tile * 0.36, tile * 0.72, tile * 0.72, tile * 0.12)
    }
    for (const { side, position } of field.keys) {
      const { x, y } = center(position)
      const r = tile * 0.105
      draw.fillStyle(sideColor[side], 0.10 + pulse * 0.06)
      draw.fillCircle(x, y, tile * 0.38)
      draw.lineStyle(Math.max(1.5, tile * 0.048), sideColor[side], 1)
      draw.strokeCircle(x - r * 0.8, y, r)
      draw.lineBetween(x + r * 0.2, y, x + r * 2.15, y)
      draw.lineBetween(x + r * 1.55, y, x + r * 1.55, y + r * 0.72)
    }
    for (const item of field.pickups) {
      const { x, y } = center(item.position)
      const r = tile * 0.23
      const color = itemColor[item.kind]
      draw.fillStyle(color, 0.14 + pulse * 0.09)
      draw.fillTriangle(x, y - r * 1.6, x - r * 1.35, y, x + r * 1.35, y)
      draw.fillTriangle(x, y + r * 1.6, x - r * 1.35, y, x + r * 1.35, y)
      draw.lineStyle(Math.max(1.5, tile * 0.045), color, 0.96)
      if (item.kind === 'radar') {
        draw.strokeCircle(x, y, r * 0.65)
        draw.lineBetween(x, y, x + r * 0.66, y - r * 0.66)
      } else if (item.kind === 'speed') {
        draw.lineBetween(x - r * 0.6, y, x + r * 0.45, y)
        draw.lineBetween(x + r * 0.45, y, x, y - r * 0.55)
        draw.lineBetween(x + r * 0.45, y, x, y + r * 0.55)
      } else if (item.kind === 'trap') {
        draw.strokeTriangle(x, y - r * 0.75, x - r * 0.67, y + r * 0.55, x + r * 0.67, y + r * 0.55)
      } else {
        draw.strokeRoundedRect(x - r * 0.54, y - r * 0.64, r * 1.08, r * 1.28, r * 0.3)
      }
    }
    for (const trap of field.traps) {
      const { x, y } = center(trap.position)
      const r = tile * 0.27
      draw.lineStyle(2, sideColor[trap.owner], 0.9)
      draw.strokeTriangle(x, y - r, x - r, y + r, x + r, y + r)
      draw.lineBetween(x, y - r * 0.38, x, y + r * 0.44)
    }
    for (const door of field.doors) {
      const { x, y } = center(door.position)
      const r = tile * 0.35
      draw.lineStyle(2, door.closed ? 0xff7d6a : 0x62dad8, door.closed ? 1 : 0.66)
      draw.strokeRoundedRect(x - r, y - r, r * 2, r * 2, 3)
      if (door.closed) {
        draw.lineBetween(x - r, y - r, x + r, y + r)
        draw.lineBetween(x + r, y - r, x - r, y + r)
      }
    }
    for (const position of field.switches) {
      const { x, y } = center(position)
      const r = tile * 0.22
      draw.lineStyle(2, 0x62dad8, 0.92)
      draw.strokeCircle(x, y, r)
      draw.lineBetween(x, y, x + r * 1.22, y - r)
    }

    for (const side of sides) {
      const player = round.players[side]
      if (!player) {
        delete motion[side]
        continue
      }
      const initial = center(player.position)
      const sprite = motion[side] ??= { point: player.position, from: initial, to: initial, position: initial, start: time, duration: baseStep }
      if (!samePoint(sprite.point, player.position)) {
        // Glide for as long as the last step actually took, so a boost or a slow keeps the motion smooth.
        // After a pause, or a jump of more than one cell, fall back to the normal step time.
        const interval = time - sprite.start
        const adjacent = Math.abs(sprite.point.x - player.position.x) + Math.abs(sprite.point.y - player.position.y) === 1
        sprite.duration = adjacent && interval < baseStep * 2.2 ? Math.max(minimumStep, interval * 0.95) : baseStep * 0.82
        sprite.point = player.position
        sprite.to = center(player.position)
        sprite.from = adjacent ? sprite.position : sprite.to
        sprite.start = time
      }
      const blend = Math.min(1, (time - sprite.start) / sprite.duration)
      const x = lerp(sprite.from.x, sprite.to.x, blend)
      const y = lerp(sprite.from.y, sprite.to.y, blend)
      sprite.position = { x, y }
      const { blue, orange } = round.players
      const offset = blue && orange && samePoint(blue.position, orange.position)
        ? (side === 'blue' ? -1 : 1) * tile * 0.14 : 0
      draw.fillStyle(sideColor[side], 0.18 + pulse * 0.08)
      draw.fillCircle(x + offset, y, tile * 0.47)
      draw.fillStyle(tint[side])
      draw.fillCircle(x + offset, y, tile * 0.28)
      draw.lineStyle(Math.max(1.5, tile * 0.055), sideColor[side], 1)
      draw.strokeCircle(x + offset, y, tile * 0.27)
      draw.fillStyle(sideColor[side])
      draw.fillCircle(x + offset, y, tile * 0.112)
    }
  }

  let frame = 0
  const loop = (time: number) => {
    paint(time)
    frame = requestAnimationFrame(loop)
  }
  paint(performance.now())
  onReady()
  frame = requestAnimationFrame(loop)
  return () => {
    cancelAnimationFrame(frame)
    canvas.remove()
  }
}
