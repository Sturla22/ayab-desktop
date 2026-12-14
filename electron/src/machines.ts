// Order is part of saved projects (machineIndex). Family is the API 6 byte.
// KC II is shown only for models with verified pattern-controlled end selection.
export const models = [
  { name: 'KH-930', family: 1, kc: 'KC II' },
  { name: 'KH-900', family: 1, kc: 'KC' },
  { name: 'KH-910', family: 0, kc: 'KC' },
  { name: 'KH-940', family: 1, kc: 'KC II' },
  { name: 'KH-950i', family: 0, kc: 'KC' },
  { name: 'KH-965i', family: 1, kc: 'KC' },
  { name: 'KH-270', family: 2, kc: 'KC' },
] as const

// Addressable AYAB positions, independent of the physical frame width.
export function bedWidth(family: number) {
  return family === 2 ? 112 : 200
}

// Original swatches. Row zero is knitted first. Both tile evenly across 112 needles.
export function bulkySample(edge: boolean) {
  const navy = 0x143754,
    ivory = 0xffedce,
    teal = 0x24887f
  if (edge)
    return Array.from({ length: 8 }, (_, row) =>
      Array.from({ length: 112 }, (_, x) => (((x >> 1) + (row >> 1)) % 2 ? navy : ivory)),
    )
  return Array.from({ length: 16 }, (_, row) =>
    Array.from({ length: 28 }, (_, x) => {
      const v = Math.abs(2 * (x % 14) - 13) + Math.abs(2 * (row % 8) - 7) * 2
      return v < 9 ? teal : v < 15 ? ivory : navy
    }),
  )
}
