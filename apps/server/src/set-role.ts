import { z } from 'zod'
import { AccountStore, emailSchema } from './accounts'
import { openDatabase } from './database'

// Accounts created on the site are players; whoever runs the server decides who may organize.
const argumentsSchema = z.object({ email: emailSchema, role: z.enum(['organizer', 'player']) })
const input = argumentsSchema.safeParse({ email: process.argv[2], role: process.argv[3] ?? 'organizer' })
if (!input.success) {
  process.stderr.write('Cần nhập email của tài khoản đã có và vai trò organizer hoặc player.\n')
  process.exitCode = 1
} else {
  const db = openDatabase()
  try {
    const { email, role } = input.data
    const label = role === 'organizer' ? 'ban tổ chức' : 'người chơi'
    const outcome = new AccountStore(db).setRole(email, role)
    if (outcome === 'missing') {
      process.stderr.write('Không có tài khoản với email này. Người đó cần đăng ký trên trang trước.\n')
      process.exitCode = 1
    } else if (outcome === 'unchanged') process.stdout.write(`${email} đã là ${label}.\n`)
    else process.stdout.write(`${email} giờ là ${label}. Tải lại trang Giải đấu để thấy thay đổi.\n`)
  } finally {
    db.close()
  }
}
