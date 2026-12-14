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

  it('lấy địa chỉ client từ proxy tin cậy và bỏ qua X-Forwarded-For do client tự gửi', async () => {
    vi.stubEnv('MAZE_TRUST_LOCAL_PROXY', '1')
    const trusted = await import('./http-security')
    expect(trusted.clientAddress({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9' }, '172.18.0.3')).toBe('203.0.113.9')
    expect(trusted.clientAddress({}, '::ffff:172.18.0.3')).toBe('172.18.0.3')
    vi.resetModules()
    vi.stubEnv('MAZE_TRUST_LOCAL_PROXY', '')
    const direct = await import('./http-security')
    expect(direct.clientAddress({ 'x-forwarded-for': '6.6.6.6' }, '198.51.100.4')).toBe('198.51.100.4')
  })
})
