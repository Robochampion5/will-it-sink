import { connection } from 'next/server'
import { getForecast } from '@/lib/forecast'

export async function GET() {
  await connection() // run on every request, never at build time
  return Response.json(await getForecast(), { headers: { 'Cache-Control': 'no-store' } })
}
