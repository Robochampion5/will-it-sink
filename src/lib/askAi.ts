// Asks our own server, which asks Gemini. Null for any failure, or after 15 seconds.
export async function askAi<T>(path: '/api/warning' | '/api/describe', body: object, stop: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([stop, AbortSignal.timeout(15_000)]),
    })
    return response.ok ? ((await response.json()) as T) : null
  } catch {
    return null
  }
}
