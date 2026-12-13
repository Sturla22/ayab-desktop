// Run with --expose-gc after building. Timings are comparative, not CI thresholds.
const { performance } = require('node:perf_hooks')
const { indexPixels, plan, garden } = require('../dist/pattern')
const { Controller, crc } = require('../dist/protocol')
const { pixels } = require('./flower.cjs')
const options = { machine: 1, start: 1, mode: 'slip', copies: 1, mirror: false, offset: 0 }
const large = {
  colors: ['a', 'b', 'c', 'd', 'e', 'f'],
  rows: Array.from({ length: 2000 }, (_, y) => Array.from({ length: 200 }, (_, x) => (x + y) % 6)),
}
function median(fn) {
  fn()
  const samples = Array.from({ length: 9 }, fn).sort((a, b) => a - b)
  return Number(samples[4].toFixed(3))
}
let held
const retainedKiB = median(() => {
  held = undefined
  global.gc()
  const start = process.memoryUsage().heapUsed
  held = plan(large, options)
  global.gc()
  // ArrayBuffer GC can lag behind V8 heap collection. Count live buffers directly.
  const buffers = held.starts.byteLength + (held.pairs?.byteLength ?? 0)
  return (process.memoryUsage().heapUsed - start + buffers) / 1024
})
console.log('200 × 2000, six yarns', {
  retainedKiB,
  planMs: median(() => {
    const start = performance.now()
    held = plan(large, options)
    return performance.now() - start
  }),
})
for (const [name, pattern] of [
  ['391', indexPixels(pixels, 4)],
  ['garden', indexPixels(garden(), 4)],
  ['full', large],
]) {
  const job = plan(pattern, { ...options, repeat: true })
  const count = Math.ceil(12000 / job.passCount) * job.passCount
  let bytes = 0
  const usPerReply = median(() => {
    const c = new Controller(job, (b) => {
      bytes += b.length
    })
    c.receive([195, 6, 1, 0, 1])
    c.receive([197, 0])
    c.receive([132, 0, 0, 0, 0, 0, 0, 0, 0, 1])
    const ack = [193, 0, 0xa0]
    c.receive([...ack, crc(ack)])
    bytes = 0
    const start = performance.now()
    for (let i = 0; i < count; i++) c.receive([130, i & 255, 0])
    return ((performance.now() - start) * 1000) / count
  })
  console.log(name, { usPerReply, bytesPerReply: Number((bytes / count).toFixed(3)) })
}

const photo = Array.from({ length: 2000 }, (_, y) =>
  Array.from({ length: 200 }, (_, x) => Math.imul(x + y * 200, 0x5f356495) & 0xffffff),
)
console.log('400,000 distinct colors', {
  indexMs: median(() => {
    const start = performance.now()
    indexPixels(photo, 6)
    return performance.now() - start
  }),
})
