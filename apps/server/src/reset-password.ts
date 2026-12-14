import { z } from 'zod'
import { AccountStore, emailSchema, passwordSchema } from './accounts'
import { openDatabase } from './database'

// There is no outgoing mail, so a forgotten password is reset by whoever runs the server.
const argumentsSchema = z.object({ email: emailSchema, password: passwordSchema })
const input = argumentsSchema.safeParse({ email: process.argv[2], password: process.env.MAZE_NEW_PASSWORD })
if (!input.success) {
  process.stderr.write('Cần nhập email và biến MAZE_NEW_PASSWORD (10–128 ký tự).\n')
  process.exitCode = 1
} else {
  const db = openDatabase()
  try {
    if (await new AccountStore(db).resetPassword(input.data.email, input.data.password)) {
      process.stdout.write(`Đã đặt lại mật khẩu cho ${input.data.email} và đăng xuất mọi phiên của tài khoản này.\n`)
    } else {
      process.stderr.write('Không có tài khoản với email này.\n')
      process.exitCode = 1
    }
  } finally {
    db.close()
  }
}
