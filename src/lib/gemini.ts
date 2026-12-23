// Server only: the one file that uses the API key. It logs nothing and saves nothing.

const MODEL = 'gemini-3.5-flash-lite' // free tier, reads Thai and pictures. The bigger free models allow about 20 questions a day and are often overloaded
const TIMEOUT_MS = 14_000 // the page gives up after 15 seconds

// Not on the live site until the warning reader has passed a final test: in the first one it read 8 of 11 real warnings right. The page and the route ask this.
export const aiIsOn = (): boolean => !!process.env.GEMINI_API_KEY && !process.env.VERCEL

export interface Question { instructions: string; shape: object; text: string | null; jpeg: string | null }

/** Gemini's answer as JSON, not checked yet. Null for any failure. */
export async function askGemini({ instructions, shape, text, jpeg }: Question): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY
  if (!key) return null
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [jpeg ? { inlineData: { mimeType: 'image/jpeg', data: jpeg } } : { text }] }],
        generationConfig: {
          responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: shape } },
          thinkingConfig: { thinkingLevel: 'MEDIUM' },
        },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return null
    const body = await response.json()
    const parts: { text?: string; thought?: boolean }[] = body.candidates[0].content.parts
    return JSON.parse(parts.filter((part) => !part.thought).map((part) => part.text ?? '').join(''))
  } catch {
    return null
  }
}

const LIMIT = 10
const WINDOW_MS = 10 * 60_000
const visits = new Map<string, number[]>()

// shortcut: counts in the memory of one server, so it isn't exact on Vercel. Fine while the key is free and has no billing.
export function mayAsk(request: Request, now = Date.now()): boolean {
  const visitor = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  for (const [who, times] of visits) if (now - times[times.length - 1] >= WINDOW_MS) visits.delete(who)
  const recent = (visits.get(visitor) ?? []).filter((time) => now - time < WINDOW_MS)
  if (recent.length >= LIMIT) return false
  visits.set(visitor, [...recent, now])
  return true
}

const HEADERS = { 'Cache-Control': 'no-store' }

/** Runs one question. read turns the request into a question, and a check of its answer. Null means a bad request. */
export async function answer(
  request: Request,
  read: (body: Record<string, unknown>) => { question: Question; check: (reply: unknown) => object | null } | null,
): Promise<Response> {
  const fail = (status: number) => new Response(null, { status, headers: HEADERS })
  if (!aiIsOn()) return fail(503)
  // Another website can't send JSON here, so it can't use up the free limit.
  if (!request.headers.get('content-type')?.startsWith('application/json')) return fail(415)
  const body = await request.json().catch(() => null)
  const asked = body && typeof body === 'object' ? read(body) : null
  if (!asked) return fail(400)
  if (!mayAsk(request)) return fail(429)
  const checked = asked.check(await askGemini(asked.question))
  return checked ? Response.json(checked, { headers: HEADERS }) : fail(502)
}

export const textUpTo = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max ? value : null
