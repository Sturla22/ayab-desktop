import type { Point } from './trace'

export type Selection = { x: number; y: number; w: number; h: number }
export function selection(a: Point, b: Point): Selection {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x) + 1,
    h: Math.abs(a.y - b.y) + 1,
  }
}

// Compute a stroke from the original cells so overlapping moves behave like cut and paste.
export function placement(
  rows: number[][],
  area: Selection,
  dest: Point,
  operation: 'copy' | 'move' | 'tile' | 'stamp',
  stamp?: number[][],
) {
  const height = rows.length,
    width = rows[0].length
  const { x, y, w, h } = area
  if (
    operation !== 'tile' &&
    (dest.x < 0 || dest.y < 0 || dest.x + w > width || dest.y + h > height)
  )
    return []
  const changes: (Point & { before: number; after: number })[] = []
  const tile = operation === 'tile'
  const left = tile ? 0 : Math.min(x, dest.x),
    top = tile ? 0 : Math.min(y, dest.y)
  const bottom = tile ? height : Math.max(y, dest.y) + h,
    right = tile ? width : Math.max(x, dest.x) + w
  for (let j = top; j < bottom; j++)
    for (let i = left; i < right; i++) {
      const before = rows[j][i]
      let after = before
      if (operation === 'move' && i >= x && i < x + w && j >= y && j < y + h) after = 0
      if (tile) after = rows[y + ((((j - y) % h) + h) % h)][x + ((((i - x) % w) + w) % w)]
      else if (i >= dest.x && i < dest.x + w && j >= dest.y && j < dest.y + h)
        after = stamp ? stamp[j - dest.y][i - dest.x] : rows[y + j - dest.y][x + i - dest.x]
      if (before !== after) changes.push({ x: i, y: j, before, after })
    }
  return changes
}

export function paintTargets(
  p: Point,
  width: number,
  height: number,
  mirrorX: boolean,
  mirrorY: boolean,
  repeat?: Selection,
) {
  const w = repeat?.w ?? width,
    h = repeat?.h ?? height
  const targets: Point[] = []
  const xs = new Set([p.x % w]),
    ys = new Set([p.y % h])
  if (mirrorX) xs.add((width - 1 - p.x) % w)
  if (mirrorY) ys.add((height - 1 - p.y) % h)
  for (const x of xs)
    for (const y of ys)
      for (let i = x; i < width; i += w)
        for (let j = y; j < height; j += h) targets.push({ x: i, y: j })
  return targets
}
