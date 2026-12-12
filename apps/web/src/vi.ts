import type { Difficulty, Reason } from '@maze-duel/core'

export const difficultyOrder = ['easy', 'normal', 'hard'] as const

export const vi = {
  gameName: 'Maze Duel',
  tagline: 'Đại chiến mê cung',
  nav: { home: 'Trang chủ', practice: 'Luyện tập', friendly: 'Giao hữu', guide: 'Hướng dẫn' },
  difficulty: {
    easy: { name: 'Dễ', description: 'Làm quen với điều khiển và cách tìm đường.' },
    normal: { name: 'Trung bình', description: 'Nhiều lối rẽ hơn, cần tính toán đường đi.' },
    hard: { name: 'Khó', description: 'Mê cung rộng dành cho người thích thử thách.' },
  } satisfies Record<Difficulty, { name: string; description: string }>,
  reasons: {
    exit: 'Đã thu thập đủ ba chìa khóa và tới cổng đích.',
    'same-tick': 'Cả hai cùng vào cổng trong một nhịp mô phỏng.',
    keys: 'Hết giờ. Người có nhiều chìa khóa hơn thắng.',
    distance: 'Hết giờ. Người còn quãng đường tối ưu ngắn hơn thắng.',
    'last-key': 'Hết giờ. Người lấy chìa khóa cuối sớm hơn thắng.',
    tie: 'Hết giờ. Hai người có kết quả bằng nhau.',
    time: 'Hết giờ trước khi hoàn thành mê cung.',
  } satisfies Record<Reason, string>,
}
