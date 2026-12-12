import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('chính sách HTTP và Socket.IO', () => {
  it('bắt buộc đúng origin HTTPS đã cấu hình và cấp cookie Secure', async () => {
    vi.stubEnv('MAZE_PUBLIC_ORIGIN', 'https://maze.example')
    vi.stubEnv('MAZE_SECURE_COOKIE', '0')
    const { firstParty, secureSession } = await import('./http-security')
    expect(secureSession).toBe(true)
    expect(firstParty({ origin: 'https://maze.example', host: 'maze.example' })).toBe(true)
    expect(firstParty({ origin: 'http://maze.example', host: 'maze.example' })).toBe(false)
    expect(firstParty({ origin: 'https://other.example', host: 'other.example' })).toBe(false)
    expect(firstParty({ 'sec-fetch-site': 'cross-site', host: 'maze.example' })).toBe(false)
    expect(firstParty({ 'sec-fetch-site': 'same-origin', host: 'maze.example' })).toBe(true)
  })

  it('giữ các yêu cầu cùng origin của Vite và công cụ dòng lệnh trong development', async () => {
    vi.stubEnv('MAZE_PUBLIC_ORIGIN', '')
    vi.stubEnv('MAZE_SECURE_COOKIE', '0')
    const { firstParty, secureSession } = await import('./http-security')
    expect(secureSession).toBe(false)
    expect(firstParty({ origin: 'http://localhost:5173', host: 'localhost:5173' })).toBe(true)
    expect(firstParty({ host: 'localhost:3001' })).toBe(true)
    expect(firstParty({ origin: 'null', host: 'localhost:5173' })).toBe(false)
  })
})
