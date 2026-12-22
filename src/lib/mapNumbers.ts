export type Point = { x: number; y: number }
export type Box = { left: number; top: number; right: number; bottom: number }

const RADIUS = 15
const GAP = 2
const FURTHEST = 160

/**
 * Where to draw each car park's number on the map, in pixels. A number stays on its own spot if it is clear there.
 * If the pin, a button or another number is in the way, it goes to the nearest free place.
 */
export function placeNumbers(spots: Point[], size: Point, taken: Box[]): Point[] {
  const placed: (Point | null)[] = spots.map(() => null)
  const isFree = ({ x, y }: Point) => {
    const r = RADIUS + GAP
    return (
      x >= r && y >= r && x <= size.x - r && y <= size.y - r &&
      taken.every((box) => x + r <= box.left || x - r >= box.right || y + r <= box.top || y - r >= box.bottom) &&
      placed.every((other) => !other || Math.hypot(x - other.x, y - other.y) >= 2 * RADIUS + GAP)
    )
  }
  const isOutside = ({ x, y }: Point) => x < 0 || y < 0 || x > size.x || y > size.y

  // Clear ones first, so a moved number never takes another one's own spot.
  spots.forEach((spot, i) => {
    if (isOutside(spot) || isFree(spot)) placed[i] = spot
  })
  spots.forEach((spot, i) => {
    for (let far = 4; !placed[i] && far <= FURTHEST; far += 4)
      for (let turn = 0; !placed[i] && turn < 24; turn++) {
        const angle = (turn * Math.PI) / 12
        const place = { x: spot.x + far * Math.cos(angle), y: spot.y + far * Math.sin(angle) }
        if (isFree(place)) placed[i] = place
      }
  })
  return spots.map((spot, i) => placed[i] ?? spot)
}
