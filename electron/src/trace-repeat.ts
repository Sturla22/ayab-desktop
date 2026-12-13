// Trace rows are top-down. Anchor repeats at the bottom left, where AYAB starts.
export type Correction = { x: number; y: number; yarn: number }

export function findRepeat(rows: number[][]) {
  const h = rows.length,
    w = rows[0].length
  function period(vertical: boolean) {
    const n = vertical ? h : w
    const across = vertical ? w : h
    const at = (i: number, j: number) => (vertical ? rows[i][j] : rows[j][i])
    // Ignore uniform axes and require a much better match than adjacent cells.
    let changes = 0
    for (let i = 1; i < n; i++)
      for (let j = 0; j < across; j++) if (at(i, j) !== at(i - 1, j)) changes++
    if (!changes) return n
    let best = Math.min(0.055, changes / ((n - 1) * across) / 3)
    let size = n
    for (let p = vertical ? 1 : 2; p <= n / 2; p++) {
      // Screen long charts with an evenly spaced sample before a full comparison.
      const cells = (n - p) * across
      const stride = Math.max(1, Math.floor(cells / 256))
      function error(step: number, stop: number) {
        let misses = 0
        for (let k = 0; k < cells; k += step) {
          const i = Math.floor(k / across),
            j = k % across
          if (at(i, j) !== at(i + p, j) && ++misses > stop) return Infinity
        }
        return misses / cells
      }
      if (stride > 1 && error(stride, 32) === Infinity) continue
      const rate = error(1, best * cells)
      if (rate < best) {
        size = p
        if (!rate) break
        // Prefer the smaller motif over a multiple with a marginally better score.
        best = rate * 0.7
      }
    }
    return size
  }
  return [period(false), period(true)]
}

export function checkRepeat(rows: number[][], width: number, height: number) {
  const h = rows.length,
    w = rows[0].length
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > w ||
    height > h
  )
    return []
  const issues: Correction[] = []
  const votes = new Uint32Array(6)
  for (let bottom = 0; bottom < height; bottom++)
    for (let left = 0; left < width; left++) {
      votes.fill(0)
      let total = 0,
        yarn = 0
      for (let y = h - 1 - bottom; y >= 0; y -= height)
        for (let x = left; x < w; x += width) {
          const id = rows[y][x]
          if (++votes[id] > votes[yarn]) yarn = id
          total++
        }
      if (total < 3 || votes[yarn] * 3 < total * 2 || votes[yarn] === total) continue
      for (let y = h - 1 - bottom; y >= 0; y -= height)
        for (let x = left; x < w; x += width) if (rows[y][x] !== yarn) issues.push({ x, y, yarn })
    }
  return issues
}

export function extractRepeat(rows: number[][], width: number, height: number) {
  return rows.slice(-height).map((row) => row.slice(0, width))
}
