import { z } from 'zod'
import { AccountStore, emailSchema, nameSchema, passwordSchema } from './accounts'
import { openDatabase } from './database'

const argumentsSchema = z.object({ email: emailSchema, name: nameSchema, password: passwordSchema })
const [, , email, name] = process.argv
const input = argumentsSchema.safeParse({ email, name, password: process.env.MAZE_ADMIN_PASSWORD })
if (!input.success) {
  process.stderr.write('Cần nhập email, tên hiển thị và biến MAZE_ADMIN_PASSWORD (10–128 ký tự).\n')
  process.exitCode = 1
} else {
  const db = openDatabase()
  try {
    const account = await new AccountStore(db).create(input.data.name, input.data.email, input.data.password, 'organizer')
    if (!account) {
      process.stderr.write('Email này đã có tài khoản.\n')
      process.exitCode = 1
    } else process.stdout.write(`Đã tạo tài khoản điều hành ${account.email}.\n`)
  } finally {
    db.close()
  }
}
