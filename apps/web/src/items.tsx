import type { ItemKind } from '@maze-duel/core'
import { closedDoorColor, hex, itemColor, switchColor } from './palette'

/** What each pickup does, worded for the player. Numbers follow `tacticalDefaults` in the core rules. */
export const itemInfo = {
  speed: {
    name: 'Tăng tốc', short: '+40% tốc độ trong 3 giây',
    detail: 'Đi nhanh hơn 40% trong 3 giây. Hợp nhất khi còn một đoạn dài tới chìa khóa hoặc cổng.',
    used: 'Tăng tốc đã bật: nhanh hơn 40% trong 3 giây.',
  },
  radar: {
    name: 'Radar', short: 'Thấy cả bản đồ trong 4 giây',
    detail: 'Mở toàn bộ bản đồ và hiện vị trí đối thủ trong 4 giây. Hữu ích nhất ở chế độ Sương mù khi chưa thấy chìa khóa.',
    used: 'Radar đã bật: thấy cả bản đồ và đối thủ trong 4 giây.',
  },
  shield: {
    name: 'Khiên', short: 'Chặn 1 lần trúng bẫy',
    detail: 'Chặn lần trúng bẫy kế tiếp của bạn. Khiên tự hết sau 10 giây nếu không dùng tới.',
    used: 'Khiên đã bật: chặn lần trúng bẫy kế tiếp trong 10 giây.',
  },
  trap: {
    name: 'Bẫy làm chậm', short: 'Đặt tại chỗ, làm chậm đối thủ',
    detail: 'Đặt ngay ô bạn đang đứng. Đối thủ đi qua bị chậm 35% trong 3 giây; bẫy không ảnh hưởng bạn và tự mất sau 15 giây. Không đặt được trên ô xuất phát, chìa khóa hoặc cổng.',
    used: 'Đã đặt bẫy tại ô bạn đang đứng. Đối thủ đi qua sẽ bị chậm.',
  },
} satisfies Record<ItemKind, { name: string; short: string; detail: string; used: string }>

export const itemOrder: readonly ItemKind[] = ['speed', 'radar', 'shield', 'trap']

/** The same diamond and inner mark the canvas board draws for a pickup (see `board.ts`). */
export function ItemGlyph({ kind, size = 18 }: { kind: ItemKind; size?: number }) {
  const color = hex(itemColor[kind])
  return (
    <svg className="item-glyph" width={size} height={size} viewBox="-1.7 -1.7 3.4 3.4" aria-hidden="true">
      <path d="M0 -1.6 L-1.35 0 L0 1.6 L1.35 0 Z" fill={color} fillOpacity={0.22} />
      <g fill="none" stroke={color} strokeWidth={0.2} strokeLinecap="round" strokeLinejoin="round">
        {kind === 'radar' && <><circle r={0.65} /><path d="M0 0 L0.66 -0.66" /></>}
        {kind === 'speed' && <path d="M-0.6 0 H0.45 M0 -0.55 L0.45 0 L0 0.55" />}
        {kind === 'trap' && <path d="M0 -0.75 L-0.67 0.55 H0.67 Z" />}
        {kind === 'shield' && <rect x={-0.54} y={-0.64} width={1.08} height={1.28} rx={0.3} />}
      </g>
    </svg>
  )
}

export function SwitchGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg className="item-glyph" width={size} height={size} viewBox="-1.3 -1.3 2.6 2.6" aria-hidden="true">
      <g fill="none" stroke={hex(switchColor)} strokeWidth={0.18} strokeLinecap="round">
        <circle r={0.7} /><path d="M0 0 L0.85 -0.7" />
      </g>
    </svg>
  )
}

export function DoorGlyph({ closed = false, size = 18 }: { closed?: boolean; size?: number }) {
  return (
    <svg className="item-glyph" width={size} height={size} viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true">
      <g fill="none" stroke={hex(closed ? closedDoorColor : switchColor)} strokeWidth={0.14} strokeLinecap="round">
        <rect x={-1} y={-1} width={2} height={2} rx={0.18} />
        {closed && <path d="M-1 -1 L1 1 M1 -1 L-1 1" />}
      </g>
    </svg>
  )
}

/** Explains every pickup plus the switch and door, for the help dialog, the guide page and the side panel. */
export function ItemGuide({ switches = true }: { switches?: boolean }) {
  return (
    <ul className="item-guide">
      {itemOrder.map((kind) => (
        <li key={kind}><ItemGlyph kind={kind} size={22} /><div><strong>{itemInfo[kind].name}</strong> {itemInfo[kind].detail}</div></li>
      ))}
      {switches && <li><SwitchGlyph size={22} /><div><strong>Công tắc</strong> Đứng trên hoặc sát công tắc rồi nhấn <kbd>E</kbd> để
        đóng <DoorGlyph size={13} /> cửa chiến thuật trong 5 giây. Cửa không đóng nếu có người đứng đó hoặc nếu cửa chặn hết đường tới đích.</div></li>}
    </ul>
  )
}

/** One line under the board naming each symbol on it. */
export function BoardLegend() {
  return (
    <div className="board-legend" aria-label="Chú thích bản đồ">
      {itemOrder.map((kind) => <span key={kind}><ItemGlyph kind={kind} size={15} /> {itemInfo[kind].name}</span>)}
      <span><SwitchGlyph size={15} /> Công tắc</span>
      <span><DoorGlyph size={13} /> Cửa</span>
    </div>
  )
}
