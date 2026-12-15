import { BookOpen, Crosshair, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { manhattan, samePoint, tickMs } from '@maze-duel/core'
import type { Feedback, RoundFrame, Slot, TacticalAction, TacticalEvent, TacticalPlayer } from '@maze-duel/core'
import { ItemGlyph, ItemGuide, SwitchGlyph, itemInfo } from './items'
import type { useGameAudio } from './useGameAudio'

const feedback: Record<Exclude<Feedback, 'pickup' | 'used'>, string> = {
  switch: 'Đã đóng cửa chiến thuật trong 5 giây.',
  slowed: 'Bạn trúng bẫy: chậm 35% trong 3 giây.',
  shielded: 'Khiên đã chặn bẫy.',
  empty: 'Ô này đang trống. Đi qua vật phẩm trên bản đồ để nhặt.',
  cooldown: 'Đang hồi. Thử lại sau giây lát.',
  protected: 'Không đặt bẫy được ở ô xuất phát, chìa khóa hoặc cổng. Sang ô khác rồi thử lại.',
  'no-switch': 'Chưa ở cạnh công tắc. Đến sát biểu tượng công tắc rồi nhấn E.',
  blocked: 'Không đóng được: cửa đang có người hoặc sẽ chặn hết đường tới đích.',
}
/** How long a message about something that just happened stays before the panel goes back to a hint. */
const messageMs = 3500

/** The slot Space uses: the chosen one, or the other one when the chosen slot is empty. */
export function activeSlot(player: TacticalPlayer, chosen: Slot): Slot {
  const other: Slot = chosen === 0 ? 1 : 0
  return !player.slots[chosen] && player.slots[other] ? other : chosen
}

function describe(event: TacticalEvent, player: TacticalPlayer, active: Slot) {
  if (event.kind === 'used' && event.item) return itemInfo[event.item].used
  if (event.kind !== 'pickup' || !event.item) return feedback[event.kind as keyof typeof feedback] ?? ''
  const name = itemInfo[event.item].name
  const index = player.slots.indexOf(event.item)
  if (index < 0) return `Đã nhặt ${name}.`
  return index === active ? `Đã nhặt ${name} vào ô ${index + 1}. Nhấn Space để dùng.`
    : `Đã nhặt ${name} vào ô ${index + 1}. Nhấn ${index + 1} để chọn, rồi Space để dùng.`
}

export function AudioControls({ audio }: { audio: ReturnType<typeof useGameAudio> }) {
  return (
    <div className="audio-controls">
      <button className="icon-button" aria-label="Tắt âm thanh" aria-pressed={audio.muted} type="button"
        onClick={() => audio.setMuted(!audio.muted)}>{audio.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
      <label>Âm lượng <input type="range" min="0" max="100" value={audio.volume} onChange={(event) => audio.setVolume(Number(event.currentTarget.value))} /></label>
    </div>
  )
}

export function TacticalPanel({ frame, playing, send }: {
  frame: Omit<RoundFrame, 'fog'>
  playing: boolean
  send: (action: TacticalAction) => void
}) {
  const [chosen, setChosen] = useState<Slot>(0)
  const [guide, setGuide] = useState<boolean>()
  const player = frame.personal
  const slot = player ? activeSlot(player, chosen) : chosen
  const last = frame.events.at(-1)
  const [shown, setShown] = useState<number>()
  useEffect(() => {
    if (!last) return
    setShown(last.id)
    const timer = setTimeout(() => setShown((id) => id === last.id ? undefined : id), messageMs)
    return () => clearTimeout(timer)
  }, [last?.id])

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (!playing || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      switch (event.code) {
        case 'Digit1':
        case 'Numpad1': event.preventDefault(); setChosen(0); break
        case 'Digit2':
        case 'Numpad2': event.preventDefault(); setChosen(1); break
        case 'Space': event.preventDefault(); send({ kind: 'use', slot }); break
        case 'KeyE': event.preventDefault(); send({ kind: 'switch' }); break
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [playing, slot, send])

  if (!player) return null
  const seconds = (until: number) => Math.ceil(Math.max(0, until - frame.tick) * tickMs / 1000)
  const effects = [
    [player.effects.speed, 'Tăng tốc'], [player.effects.slow, 'Bị chậm'],
    [player.effects.radar, 'Radar'], [player.effects.shield, 'Khiên'],
  ] as const
  const remaining = effects.filter(([until]) => until > frame.tick)
  const position = frame.own.position
  const nearSwitch = frame.field.switches.some((point) => manhattan(point, position) <= 1)
  const selected = player.slots[slot]
  const coolingDown = player.cooldownUntil > frame.tick
  const full = player.slots.every(Boolean)
  const blockedPickup = full && frame.field.pickups.some((item) => samePoint(item.position, position))
  const message = last && last.id === shown ? describe(last, player, slot)
    : !playing ? 'Vật phẩm là các hình thoi màu trên bản đồ. Đi qua để nhặt, tối đa 2 món.'
    : blockedPickup ? 'Hai ô đã đầy. Dùng bớt một món rồi đi lại vào ô này để nhặt.'
    : nearSwitch ? 'Bạn đang cạnh công tắc: nhấn E để đóng cửa 5 giây.'
    : selected ? `Nhấn Space để dùng ${itemInfo[selected].name}: ${itemInfo[selected].short.toLowerCase()}.`
    : 'Đi qua vật phẩm hình thoi trên bản đồ để nhặt (tối đa 2 món).'
  const guideOpen = guide ?? !playing

  return (
    <section className="surface practice-panel tactical-panel" aria-label="Chiến thuật">
      <h2><Crosshair size={19} /> Vật phẩm</h2>
      <div className="tactical-slots">
        {player.slots.map((item, index) => {
          const name = item ? itemInfo[item].name : 'Trống'
          return (
            <button type="button" key={index} aria-pressed={index === slot} aria-label={`Ô ${index + 1}: ${name}`}
              className={item ? 'filled' : undefined} onClick={() => setChosen(index === 0 ? 0 : 1)}>
              <kbd>{index + 1}</kbd>
              {item ? <ItemGlyph kind={item} size={22} /> : <span className="slot-empty" aria-hidden="true" />}
              <span><strong>{name}</strong>{item && <small>{itemInfo[item].short}</small>}</span>
            </button>
          )
        })}
      </div>
      <div className="tactical-actions">
        <button type="button" className="btn btn-primary" disabled={!playing || !selected || coolingDown}
          onClick={() => send({ kind: 'use', slot })}>
          <kbd>Space</kbd> {coolingDown && selected ? `Đang hồi ${seconds(player.cooldownUntil)}s`
            : `Dùng ${selected ? itemInfo[selected].name : 'vật phẩm'}`}
        </button>
        <button type="button" className={`btn btn-outline${nearSwitch && playing ? ' switch-ready' : ''}`} disabled={!playing}
          title="Đứng trên hoặc sát công tắc để đóng cửa chiến thuật 5 giây"
          onClick={() => send({ kind: 'switch' })}><kbd>E</kbd> <SwitchGlyph size={14} /> Công tắc</button>
      </div>
      {remaining.length > 0 && <div className="tactical-effects" aria-label="Hiệu ứng đang có">
        {remaining.map(([until, label]) => <span key={label} className={label === 'Bị chậm' ? 'bad' : undefined}>{label} · {seconds(until)}s</span>)}
      </div>}
      <p className="tactical-feedback" role="status">{message}</p>
      <button type="button" className="friendly-help" aria-expanded={guideOpen} onClick={() => setGuide(!guideOpen)}>
        <BookOpen size={15} /> Công dụng vật phẩm và công tắc
      </button>
      {guideOpen && <ItemGuide />}
    </section>
  )
}
