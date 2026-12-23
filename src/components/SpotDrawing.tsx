'use client'

import { useSyncExternalStore } from 'react'
import type { drawingKey as keyOf } from '@/lib/panels'
import { reaches } from '@/lib/assess'
import type { Car, ParkingType } from '@/lib/types'
import { joinSentences } from '@/lib/text'
import { useLang } from './LangContext'

// The drawing from our design file. 1 unit is 1 cm for the water and the dashed line; Y is the ground.
const Y = 236
const INK = '#0f2a3d'
const WATER = '#1d6fa5'
const ROAD = '#5c6b76'

// outline, windows, front wheel, rear wheel, nose, door seams, tail x. u is the underside.
type Shape = [string, string, number, number, [number, number], number[], number]
const BODY: Record<Car['body'], (u: number) => Shape> = {
  sedan: (u) => [`M10 ${u + 14}L8 52C8 64 13 71 24 75C60 85 98 92 132 96L184 132C198 142 212 146 234 147L266 147C298 147 322 141 344 130L392 107L438 103C447 102 451 97 451 89L452 ${u + 18}Q452 ${u} 436 ${u}L26 ${u}Q10 ${u} 10 ${u + 14}Z`, 'M150 100L192 129C204 136 214 138 232 138L238 138L238 100ZM248 138L268 138C294 138 314 133 334 124L366 107L362 100L248 100Z', 90, 362, [24, 75], [158, 243, 322], 451],
  hatchback: (u) => [`M10 ${u + 14}L8 54C8 66 13 73 24 77C54 86 82 92 112 97L160 134C174 146 190 151 214 152L318 152C340 152 354 148 364 140L396 106C402 100 404 92 404 84L404 ${u + 18}Q404 ${u} 388 ${u}L26 ${u}Q10 ${u} 10 ${u + 14}Z`, 'M130 101L168 131C180 140 192 143 212 143L222 143L222 101ZM232 143L316 143C332 143 342 141 350 134L376 106L374 101L232 101Z', 82, 328, [24, 77], [136, 227, 298], 404],
  suv: (u) => [`M10 ${u + 18}L8 66C8 79 13 86 24 90C56 100 88 106 120 110L168 150C182 161 196 165 218 166L372 166C392 166 404 161 411 151L432 112C437 104 438 96 438 88L438 ${u + 20}Q438 ${u} 422 ${u}L26 ${u}Q10 ${u} 10 ${u + 18}Z`, 'M138 114L178 147C188 154 198 156 214 156L226 156L226 114ZM236 156L320 156L320 114L236 114ZM330 156L370 156C384 156 392 153 397 145L413 114L330 114Z', 90, 352, [24, 90], [144, 231, 316], 438],
  mpv: (u) => [`M10 ${u + 18}L8 66C8 79 13 86 24 90C50 98 74 103 98 107L158 158C172 169 188 173 212 174L396 174C414 174 425 169 430 158L444 112C447 104 448 96 448 88L448 ${u + 20}Q448 ${u} 432 ${u}L26 ${u}Q10 ${u} 10 ${u + 18}Z`, 'M118 111L168 154C178 162 190 164 208 164L222 164L222 111ZM232 164L330 164L330 111L232 111ZM340 164L394 164C406 164 413 161 416 152L428 111L340 111Z', 86, 366, [24, 90], [124, 227, 335], 448],
  pickup: (u) => [`M10 ${u + 20}L8 74C8 88 13 96 24 100C58 110 92 116 124 119L168 158C180 169 194 174 214 175L288 175C304 175 313 170 317 158L326 119L516 119C523 119 526 116 526 109L526 ${u + 26}Q526 ${u + 10} 512 ${u + 10}L470 ${u + 10}L330 ${u}L26 ${u}Q10 ${u} 10 ${u + 20}Z`, 'M144 123L180 155C189 163 198 165 212 165L222 165L222 123ZM232 165L286 165C297 165 302 162 305 153L313 123L232 123Z', 96, 412, [24, 100], [148, 227, 322], 526],
}
const LENGTH: Record<Car['body'], number> = { sedan: 450, hatchback: 408, suv: 450, mpv: 450, pickup: 530 }

function CarShape({ body, u, x, y, k = 1 }: { body: Car['body']; u: number; x: number; y: number; k?: number }) {
  const [outline, windows, front, rear, [nx, ny], seams, tail] = BODY[body](u)
  const r = body === 'pickup' || body === 'suv' ? 37 : 33
  const belt = ny + (body === 'sedan' || body === 'hatchback' ? 22 : 16)
  return (
    <g data-testid="car" data-body={body} data-y={y} transform={`translate(${x} ${y}) scale(${k} ${-k})`}>
      <path d={outline} fill="#f7fafb" stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d={windows} fill="#58788b" />
      {seams.map((q) => <path key={q} d={`M${q} ${belt}V${u + 12}`} stroke="#9fb1bd" strokeWidth={1.8} />)}
      {seams.slice(1).map((q) => <rect key={q} x={q - 22} y={belt - 13} width={14} height={3.6} rx={1.8} fill="#7c8e9a" />)}
      <path d={`M${nx - 13} ${ny - 7}L${nx + 30} ${ny + 4}L${nx + 22} ${ny - 9}L${nx - 15} ${ny - 19}Z`} fill="#f4d98a" stroke={INK} strokeWidth={1.6} />
      <rect x={tail - 9} y={ny - 10} width={9} height={20} fill="#b8281f" />
      <path d={`M12 ${u + 13}H${tail - 2}`} stroke="#c3ced5" strokeWidth={3} />
      {[front, rear].map((q) => (
        <g key={q}>
          <path d={`M${q - r - 6} ${u - 1}V${r}A${r + 6} ${r + 6} 0 0 0 ${q + r + 6} ${r}V${u - 1}Z`} fill={INK} />
          <circle cx={q} cy={r} r={r} fill="#24343f" />
          <circle cx={q} cy={r} r={r * 0.64} fill="#c3ced5" />
          {[0, 72, 144, 216, 288].map((d) => <path key={d} d={`M${q} ${r}V${r + r * 0.6}`} stroke="#7c8e9a" strokeWidth={5} transform={`rotate(${d} ${q} ${r})`} />)}
          <circle cx={q} cy={r} r={r * 0.16} fill="#24343f" />
        </g>
      ))}
    </g>
  )
}

// A measuring post, 0 to 100 cm. Drawn after the water, or the water would cover its numbers.
function Post({ x, narrow }: { x: number; narrow: boolean }) {
  return (
    <g>
      <rect x={x} y={Y - 104} width={16} height={104} fill="#fff" stroke={INK} strokeWidth={2} />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={x + 1} y={Y - i * 20 - 10} width={14} height={10} fill={INK} />)}
      {(narrow ? [20, 60, 100] : [20, 40, 60, 80, 100]).map((n) => (
        <text key={n} x={x + 22} y={Y - n + (narrow ? 8 : 5)} fontSize={narrow ? 22 : 16} fontWeight={600} fill={INK} stroke="#fff" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">{n}</text>
      ))}
    </g>
  )
}

const Water = ({ width, cm }: { width: number; cm: number }) => (
  <g>
    <rect data-testid="water" x={0} y={Y - cm} width={width} height={cm} fill={WATER} fillOpacity={0.5} />
    <rect x={0} y={Y - cm - 1.5} width={width} height={3} fill={WATER} />
  </g>
)

const Limit = ({ from, to, cm }: { from: number; to: number; cm: number }) => (
  <path data-testid="limit-line" data-y={Y - cm} d={`M${from} ${Y - cm}H${to}`} stroke="#b8281f" strokeWidth={3} strokeDasharray="9 6" />
)

const Ground = () => (
  <g>
    <rect data-testid="ground" x={0} y={Y} width={760} height={60} fill={ROAD} />
    <path d="M20 254H750" stroke="#f3f6f8" strokeWidth={4} strokeDasharray="46 34" />
  </g>
)

const PHONE = '(max-width: 599px)'
const watchPhone = (changed: () => void) => {
  const query = window.matchMedia?.(PHONE)
  query?.addEventListener('change', changed)
  return () => query?.removeEventListener('change', changed)
}
const isPhone = () => window.matchMedia?.(PHONE).matches ?? false

export function SpotDrawing({ parking, body, limitCm, worstCm, drawingKey, carName }: {
  parking: ParkingType
  body: Car['body']
  limitCm: number | null
  worstCm: number | null
  drawingKey: ReturnType<typeof keyOf>
  carName: string
}) {
  const { lang, t } = useLang()
  const narrow = useSyncExternalStore(watchPhone, isPhone, () => false)
  const length = LENGTH[body]
  const limit = parking === 'upper' ? null : limitCm
  // Only the picture of the car is capped. The dashed line always uses the real height.
  const u = Math.min(45, (parking === 'street' && limitCm) || 16)

  const flood = drawingKey.flood && `${t.drawing.worst} ${drawingKey.flood}`
  const mine = parking === 'basement' ? t.drawing.garage : t.drawing.underside(t.yourCar(carName))
  const version = drawingKey.variesByVersion ? t.drawing.varies : ''
  const parts = [
    t.drawing.toScale,
    flood ?? t.drawing.noWater,
    drawingKey.limit && `${mine} ${drawingKey.limit}${version}`,
    parking === 'upper' && t.drawing.upperFloor,
  ].filter((part): part is string => !!part)
  const label = joinSentences(parts, lang) + (lang === 'en' ? '.' : '')

  // Phones get a closer crop with the post beside the car, so the car and numbers stay readable.
  let view = '0 0 760 270'
  let scene
  if (parking === 'street') {
    const x = (660 - length) / 2
    const post = narrow ? x + length + 12 : 690
    if (narrow) view = `${x - 2} 45 ${length + 77} 225`
    scene = (
      <>
        <CarShape body={body} u={u} x={x} y={Y} />
        {worstCm !== null && <Water width={760} cm={worstCm} />}
        <Post x={post} narrow={narrow} />
        {limit !== null && <Limit from={x - 34} to={x + length + (narrow ? 8 : 34)} cm={limit} />}
        <Ground />
      </>
    )
  } else if (parking === 'basement') {
    const flooded = worstCm !== null && limit !== null && reaches(worstCm, limit)
    const e = limit ?? 0
    if (narrow) view = '150 90 600 180'
    scene = (
      <>
        <rect x={420} y={Y - 132} width={340} height={14} fill={ROAD} />
        <CarShape body={body} u={u} x={478} y={Y + 25} k={0.5} />
        {worstCm !== null && <Water width={300} cm={worstCm} />}
        <Post x={narrow ? 162 : 26} narrow={narrow} />
        <rect data-testid="ground" x={0} y={Y} width={258} height={60} fill={ROAD} />
        <path d={`M257 ${Y}L276 ${Y - e}H324L348 ${Y}L560 ${Y + 26}H760V296H257Z`} fill={ROAD} />
        {flooded && <path data-testid="garage-water" d={`M300 ${Y - e}H324L348 ${Y}L560 ${Y + 26}H760V${Y - 6}H356L326 ${Y - worstCm}H300Z`} fill={WATER} fillOpacity={0.55} />}
        {limit !== null && <Limit from={252} to={348} cm={limit} />}
      </>
    )
  } else {
    const floor = Y - 62
    const x = (660 - 450) / 2
    const post = narrow ? x + length * 0.98 + 10 : 690
    if (narrow) view = `${x - 2} 0 ${length * 0.98 + 75} 270`
    scene = (
      <>
        <CarShape body={body} u={u} x={x} y={floor} k={0.98} />
        <rect x={40} y={floor} width={620} height={13} fill="#445865" />
        {[60, 340, 622].map((px) => <rect key={px} x={px} y={floor + 13} width={18} height={50} fill="#7c8e9a" />)}
        {worstCm !== null && <Water width={760} cm={worstCm} />}
        <Post x={post} narrow={narrow} />
        <Ground />
      </>
    )
  }

  return (
    <div className="see">
      <ul className="key">
        {flood ? (
          <li><i aria-hidden="true" /><span>{t.drawing.worst} <b>{drawingKey.flood}</b></span></li>
        ) : (
          <li><span>{t.drawing.noFlood}</span></li>
        )}
        {drawingKey.limit && (
          <li><i className="u" aria-hidden="true" /><span>{mine} <b>{drawingKey.limit}</b>{version}</span></li>
        )}
      </ul>
      <svg viewBox={view} role="img" aria-label={label}>{scene}</svg>
    </div>
  )
}
