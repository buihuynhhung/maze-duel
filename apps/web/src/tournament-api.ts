export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const send = () => fetch(`/api${path}`, {
    method,
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  let response: Response
  if (method === 'GET') {
    const first = await send().catch(() => null)
    if (!first || [502, 503, 504].includes(first.status)) {
      await first?.body?.cancel()
      response = await send()
    } else response = first
  } else response = await send()
  const value = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(typeof value?.error === 'string' ? value.error : 'Máy chủ chưa thể hoàn tất thao tác.')
  }
  return value as T
}
