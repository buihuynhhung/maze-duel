import type { MatchStatus, ReviewReason, RoomPhase, Stage } from '@maze-duel/core'

export const stageLabels: Record<Stage, string> = {
  qualifier: 'Sơ loại', round32: 'Vòng 1/16', round16: 'Vòng 1/8', quarter: 'Tứ kết',
  semi: 'Bán kết', final: 'Chung kết', bronze: 'Tranh hạng ba',
}
export const matchLabels: Record<MatchStatus, string> = {
  pending: 'Chờ đủ cặp', ready: 'Sẵn sàng', active: 'Đang thi đấu', complete: 'Đã kết thúc', bye: 'Miễn đấu', review: 'Chờ xử lý',
}
export const phaseLabels: Record<RoomPhase, string> = {
  WAITING: 'Phòng chờ', READY: 'Sẵn sàng', COUNTDOWN: 'Đếm ngược', PLAYING: 'Đang đấu',
  PAUSED: 'Ban tổ chức tạm dừng', RECONNECTING: 'Kết nối lại', ROUND_END: 'Hết ván', CANCELLED: 'Ván đã hủy',
}
export const reviewLabels: Record<ReviewReason, string> = {
  draws: 'Chạm giới hạn hòa', disconnect: 'Hết hạn kết nối lại',
}
