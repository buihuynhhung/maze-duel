import { distancesFrom, gridBeforeExit, samePoint, sides } from './maze'
import type { Maze, Point, Side } from './maze'
import type { Player, Round } from './round'
import { cellIndex, manhattan, objectives, withBlockedCells } from './tactical-map'
import type { Door, ItemKind, Pickup, TacticalLayout } from './tactical-map'
import { tickMs } from './timing'

export type Slot = 0 | 1
export type TacticalAction = { kind: 'use'; slot: Slot } | { kind: 'switch' }
export type TacticalActions = Readonly<Partial<Record<Side, TacticalAction>>>
export type Effects = Readonly<{ speed: number; slow: number; radar: number; shield: number }>
export type Inventory = readonly [ItemKind | null, ItemKind | null]
export type TacticalPlayer = Readonly<{ slots: Inventory; effects: Effects; cooldownUntil: number }>
export type Trap = Readonly<{ owner: Side; position: Point; expiresAt: number }>
export type TacticalDoor = Door & Readonly<{ closedUntil: number; readyAt: number }>
export type Feedback = 'pickup' | 'used' | 'switch' | 'slowed' | 'shielded' | 'empty' | 'cooldown' | 'protected' | 'no-switch' | 'blocked'
export type TacticalEvent = Readonly<{ id: number; kind: Feedback; item?: ItemKind }>

export const tacticalDefaults = {
  enabled: { radar: true, speed: true, trap: true, shield: true },
  switches: true,
  visionRadius: 4,
  speedBonus: 0.40,
  speedMs: 3000,
  slowReduction: 0.35,
  slowMs: 3000,
  trapMs: 15_000,
  radarMs: 4000,
  shieldMs: 10_000,
  doorMs: 5000,
  doorCooldownMs: 2000,
  itemCooldownMs: 1000,
}
export type TacticalConfig = typeof tacticalDefaults
export type TacticalState = Readonly<{
  config: TacticalConfig
  players: Readonly<Record<Side, TacticalPlayer>>
  pickups: readonly Pickup[]
  doors: readonly TacticalDoor[]
  traps: readonly Trap[]
  events: Readonly<Record<Side, readonly TacticalEvent[]>>
  eventId: number
}>

const ticks = (milliseconds: number) => Math.ceil(milliseconds / tickMs)
const player = (): TacticalPlayer => ({ slots: [null, null], effects: { speed: 0, slow: 0, radar: 0, shield: 0 }, cooldownUntil: 0 })

export function createTactics(layout: TacticalLayout, config: TacticalConfig = tacticalDefaults): TacticalState {
  return {
    config, players: { blue: player(), orange: player() },
    pickups: layout.pickups.filter((item) => config.enabled[item.kind]),
    doors: config.switches ? layout.doors.map((door) => ({ ...door, closedUntil: 0, readyAt: 0 })) : [],
    traps: [], events: { blue: [], orange: [] }, eventId: 0,
  }
}

function updatePlayer(state: TacticalState, side: Side, value: TacticalPlayer): TacticalState {
  return { ...state, players: { ...state.players, [side]: value } }
}

function notify(state: TacticalState, side: Side, kind: Feedback, item?: ItemKind): TacticalState {
  const id = state.eventId + 1
  return { ...state, eventId: id, events: { ...state.events, [side]: [...state.events[side].slice(-7), { id, kind, item }] } }
}

export function doorPositions(state: TacticalState | undefined, tick: number) {
  return state?.doors.filter((door) => door.closedUntil > tick).map((door) => door.position) ?? []
}

export function movementRate(state: TacticalState | undefined, side: Side, tick: number) {
  if (!state) return 1
  const { effects } = state.players[side]
  const speed = effects.speed > tick ? 1 + state.config.speedBonus : 1
  const slow = effects.slow > tick ? 1 - state.config.slowReduction : 1
  return speed * slow
}

export function canPlaceTrap(maze: Maze, state: TacticalState, position: Point) {
  return !objectives(maze).some((p) => samePoint(p, position)) &&
    !state.traps.some((trap) => samePoint(trap.position, position))
}

function useItem(round: Round, state: TacticalState, side: Side, slot: Slot, tick: number) {
  const actor = state.players[side]
  const item = actor.slots[slot]
  if (!item) return notify(state, side, 'empty')
  if (actor.cooldownUntil > tick) return notify(state, side, 'cooldown')

  const { config } = state
  const position = round.players[side].position
  const effects = { ...actor.effects }
  let traps = state.traps
  switch (item) {
    case 'radar': effects.radar = tick + ticks(config.radarMs); break
    case 'speed': effects.speed = tick + ticks(config.speedMs); break
    case 'shield': effects.shield = tick + ticks(config.shieldMs); break
    case 'trap':
      if (!canPlaceTrap(round.maze, state, position)) return notify(state, side, 'protected')
      traps = [...traps, { position, owner: side, expiresAt: tick + ticks(config.trapMs) }]
      break
  }
  const slots: [ItemKind | null, ItemKind | null] = [...actor.slots]
  slots[slot] = null
  return notify(updatePlayer({ ...state, traps }, side, {
    slots, effects, cooldownUntil: tick + ticks(config.itemCooldownMs),
  }), side, 'used', item)
}

export function canCloseDoor(round: Round, blocked: readonly Point[], candidate: Point) {
  const active = round.hasOpponent ? sides : ['blue'] as const
  if (active.some((side) => samePoint(round.players[side].position, candidate))) return false
  const grid = withBlockedCells(round.maze, [...blocked, candidate])
  const final = distancesFrom(grid, round.maze.exit)
  const locked = gridBeforeExit(grid)
  return active.every((side) => {
    const player = round.players[side]
    if (final[cellIndex(player.position, grid.size)] < 0) return false
    if (player.keys === 7) return true
    const route = distancesFrom(locked, player.position)
    return round.maze.keys[side].every((key, index) => (player.keys & (1 << index)) !== 0 ||
      route[cellIndex(key, grid.size)] >= 0)
  })
}

function flipSwitch(round: Round, state: TacticalState, side: Side, tick: number) {
  const position = round.players[side].position
  const door = state.doors.filter((entry) => manhattan(entry.control, position) <= 1)
    .sort((a, b) => manhattan(a.control, position) - manhattan(b.control, position))[0]
  if (!door) return notify(state, side, 'no-switch')
  if (door.readyAt > tick) return notify(state, side, 'cooldown')
  if (!canCloseDoor(round, doorPositions(state, tick), door.position)) return notify(state, side, 'blocked')
  const closedUntil = tick + ticks(state.config.doorMs)
  const doors = state.doors.map((entry) => entry.id === door.id
    ? { ...entry, closedUntil, readyAt: closedUntil + ticks(state.config.doorCooldownMs) } : entry)
  return notify({ ...state, doors }, side, 'switch')
}

export function beforeMovement(round: Round, actions: TacticalActions, tick: number) {
  let state = round.tactics
  if (!state) return undefined
  if (state.traps.some((trap) => trap.expiresAt <= tick)) {
    state = { ...state, traps: state.traps.filter((trap) => trap.expiresAt > tick) }
  }
  for (const side of round.hasOpponent ? sides : ['blue'] as const) {
    const action = actions[side]
    if (action?.kind === 'use') state = useItem(round, state, side, action.slot, tick)
    if (action?.kind === 'switch') state = flipSwitch(round, state, side, tick)
  }
  return state
}

/**
 * A pickup goes to the player who steps onto it with a free slot. When both step onto it in the same tick,
 * the copy goes to the player on whose half it was placed: even ids are the copies on blue's side, odd ids
 * their orange mirrors.
 */
export function pickupWinner(item: Pickup, candidates: readonly Side[]): Side | undefined {
  if (candidates.length <= 1) return candidates[0]
  const home: Side = item.id % 2 === 0 ? 'blue' : 'orange'
  return candidates.includes(home) ? home : undefined
}

export function afterMovement(round: Round, state: TacticalState | undefined, players: Round['players'], tick: number) {
  if (!state) return undefined
  const active = round.hasOpponent ? sides : ['blue'] as const
  const moved = active.filter((side) => !samePoint(players[side].position, round.players[side].position))
  for (const side of moved) {
    const position = players[side].position
    const trap = state.traps.find((entry) => entry.owner !== side && samePoint(entry.position, position))
    if (!trap) continue
    const actor = state.players[side]
    const shielded = actor.effects.shield > tick
    const effects = shielded ? { ...actor.effects, shield: 0 } : { ...actor.effects, slow: tick + ticks(state.config.slowMs) }
    state = notify(updatePlayer({ ...state, traps: state.traps.filter((entry) => entry !== trap) }, side, { ...actor, effects }),
      side, shielded ? 'shielded' : 'slowed')
  }
  for (const item of state.pickups) {
    const current = state
    const candidates = moved.filter((side) =>
      samePoint(players[side].position, item.position) && current.players[side].slots.includes(null))
    const side = pickupWinner(item, candidates)
    if (!side) continue
    const actor = state.players[side]
    const slots: [ItemKind | null, ItemKind | null] = [...actor.slots]
    slots[actor.slots.indexOf(null)] = item.kind
    state = notify(updatePlayer({ ...state, pickups: state.pickups.filter((entry) => entry !== item) }, side, { ...actor, slots }),
      side, 'pickup', item.kind)
  }
  return state
}
