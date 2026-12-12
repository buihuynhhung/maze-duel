import { copyDatabase } from './database-files'
import { databasePath } from './database'

const [, , command, first, second, ...extra] = process.argv
try {
  if (command === 'backup' && first && !second) {
    copyDatabase(databasePath(), first)
    process.stdout.write(`Đã sao lưu vào ${first}.\n`)
  } else if (command === 'restore' && first && second && extra.length === 0) {
    copyDatabase(first, second, true)
    process.stdout.write(`Đã khôi phục vào ${second}. Người dùng cần đăng nhập lại.\n`)
  } else {
    throw new Error('Dùng backup <tệp-đích> hoặc restore <bản-sao> <tệp-đích-mới>.')
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`Không hoàn thành thao tác dữ liệu. ${message}\n`)
  process.exitCode = 1
}
