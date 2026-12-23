import { bangkokDate } from '@/lib/bangkokDate'
import { answer, textUpTo } from '@/lib/gemini'
import { WARNING_SHAPE, warningPrompt } from '@/lib/prompts'
import { MAX_WARNING_TEXT, readWarningReply } from '@/lib/warning'

const MAX_PICTURE = 4_000_000 // base64 letters. Vercel takes 4.5 MB
const isJpeg = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/9j/') && value.length <= MAX_PICTURE && /^[A-Za-z0-9+/]+={0,2}$/.test(value)

export const POST = (request: Request) =>
  answer(request, (body) => {
    const jpeg = isJpeg(body.jpeg) ? body.jpeg : null
    const text = jpeg ? null : textUpTo(body.text, MAX_WARNING_TEXT)
    if (!jpeg && !text) return null
    const instructions = warningPrompt(bangkokDate(Date.now()), body.lang === 'th' ? 'th' : 'en')
    return { question: { instructions, shape: WARNING_SHAPE, text, jpeg }, check: (reply) => readWarningReply(reply, text) }
  })
