import { Crosshair, Gauge, Power, Radar, Shield, TriangleAlert, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { tickMs } from '@maze-duel/core'
import type { Feedback, ItemKind, RoundFrame, Slot, TacticalAction } from '@maze-duel/core'
import type { useGameAudio } from './useGameAudio'

const items = {
  radar: { name: 'Radar', Icon: Radar },
  speed: { name: 'Tăng tốc', Icon: Gauge },
  trap: { name: 'Bẫy làm chậm', Icon: TriangleAlert },
  shield: { name: 'Khiên', Icon: Shield },
} satisfies Record<ItemKind, { name: string; Icon: typeof Radar }>
const feedback: Record<Feedback, string> = {
  pickup: 'Đã nhặt', used: 'Đã dùng', switch: 'Đã đóng cửa chiến thuật.',
  slowed: 'Bạn trúng bẫy làm chậm.', shielded: 'Khiên đã chặn bẫy.',
  empty: 'Ô này đang trống.', cooldown: 'Đang hồi. Hãy thử lại sau.',
  protected: 'Không thể đặt bẫy tại ô này.', 'no-switch': 'Đến sát công tắc để tương tác.',
  blocked: 'Cửa đang có người hoặc đóng cửa sẽ chặn đường đi.',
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
  const [slot, setSlot] = useState<Slot>(0)
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (!playing || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      switch (event.code) {
        case 'Digit1':
        case 'Numpad1': event.preventDefault(); setSlot(0); break
        case 'Digit2':
        case 'Numpad2': event.preventDefault(); setSlot(1); break
        case 'Space': event.preventDefault(); send({ kind: 'use', slot }); break
        case 'KeyE': event.preventDefault(); send({ kind: 'switch' }); break
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [playing, slot, send])

  const player = frame.personal
  if (!player) return null
  const last = frame.events.at(-1)
  const seconds = (until: number) => Math.ceil(Math.max(0, until - frame.tick) * tickMs / 1000)
  const active = [
    [player.effects.speed, 'Tăng tốc'], [player.effects.slow, 'Làm chậm'],
    [player.effects.radar, 'Radar'], [player.effects.shield, 'Khiên'],
  ] as const
  const remaining = active.filter(([until]) => until > frame.tick)
  return (
    <section className="surface practice-panel tactical-panel" aria-label="Chiến thuật">
      <h2><Crosshair size={19} /> Chiến thuật</h2>
      <div className="choice-row tactical-slots">
        {player.slots.map((item, index) => {
          const Icon = item && items[item].Icon
          const name = item ? items[item].name : 'Trống'
          return (
            <button type="button" key={index} aria-pressed={index === slot} aria-label={`Ô ${index + 1}: ${name}`}
              onClick={() => setSlot(index === 0 ? 0 : 1)}>
              <kbd>{index + 1}</kbd>{Icon && <Icon size={15} />} {name}
            </button>
          )
        })}
      </div>
      <div className="tactical-actions">
        <button type="button" className="btn btn-outline" disabled={!playing || !player.slots[slot]}
          onClick={() => send({ kind: 'use', slot })}><kbd>Space</kbd> Dùng</button>
        <button type="button" className="btn btn-outline" disabled={!playing}
          onClick={() => send({ kind: 'switch' })}><kbd>E</kbd> Công tắc</button>
      </div>
      {remaining.length > 0 && <div className="tactical-effects" aria-label="Hiệu ứng đang dùng">
        {remaining.map(([until, label]) => <span key={label}>{label} · {seconds(until)}s</span>)}
      </div>}
      <p className="tactical-feedback" role="status">{last ? `${feedback[last.kind]}${last.item ? ` ${items[last.item].name}.` : ''}` :
        player.cooldownUntil > frame.tick ? 'Vật phẩm đang hồi.' : 'Đi qua vật phẩm để nhặt.'}</p>
    </section>
  )
}
