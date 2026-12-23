import { loadCars } from '@/lib/data'
import { MAX_DESCRIPTION, readDescribeReply } from '@/lib/describe'
import { answer, textUpTo } from '@/lib/gemini'
import { SPOT_SHAPE, spotPrompt } from '@/lib/prompts'

const cars = loadCars().filter((car) => car.market === 'TH').map((car) => `${car.make} ${car.model}`)

export const POST = (request: Request) =>
  answer(request, (body) => {
    const text = textUpTo(body.text, MAX_DESCRIPTION)
    if (!text) return null
    return { question: { instructions: spotPrompt(cars), shape: SPOT_SHAPE, text, jpeg: null }, check: (reply) => readDescribeReply(reply, text) }
  })
