import { msg } from './i18n'
import { Job, mask, passAt } from './pattern'

// API 6 extension on this fork. Older R3/R4 firmware ignores the high
// start bits and receives ordinary, full-width 0x42 replies throughout.
const compactLines = 0x80
const repeatingLines = 0x20
const requested = compactLines | repeatingLines
const table = Uint8Array.from({ length: 256 }, (_, b) => {
  for (let j = 0; j < 8; j++) b = (b >> 1) ^ (b & 1 ? 0x8c : 0)
  return b
})
export function crc(data: number[]) {
  let hash = 0
  for (const b of data) hash = table[hash ^ b]
  return hash
}
export function frame(data: number[]) {
  const bytes = Buffer.allocUnsafe(data.length * 2 + 2)
  let n = 0
  bytes[n++] = 192
  for (const b of data) {
    if (b === 192 || b === 219) {
      bytes[n++] = 219
      bytes[n++] = b === 192 ? 220 : 221
    } else bytes[n++] = b
  }
  bytes[n++] = 192
  return bytes.subarray(0, n)
}
export class Decoder {
  private bytes: number[] = []
  private escape = false
  private bad = false
  read(chunk: Buffer, receive: (packet: number[]) => void) {
    for (const b of chunk) {
      if (b === 192) {
        if (this.bytes.length && !this.bad && !this.escape) receive(this.bytes)
        this.bytes = []
        this.escape = this.bad = false
      } else if (this.bytes.length >= 128) this.bad = true
      else if (this.escape) {
        if (b !== 220 && b !== 221) this.bad = true
        this.bytes.push(b === 220 ? 192 : 219)
        this.escape = false
      } else if (b === 219) this.escape = true
      else this.bytes.push(b)
    }
  }
}

export type Progress = {
  phase: string
  line: number
  direction: number
  version: string
  sensors?: string
  result?: string
}
export class Controller {
  private formats = 0
  private pair = -1
  private pairBits: number[] = []
  phase = 'info'
  line = -1
  direction = 0
  version = ''
  sensors = ''
  result = ''
  constructor(
    private job: Job,
    private send: (packet: Buffer) => void,
    readonly testing = false,
  ) {}
  status(): Progress {
    return {
      phase: this.phase,
      line: this.line,
      direction: this.direction,
      version: this.version,
      sensors: this.sensors,
      result: this.result,
    }
  }
  command(code: number, ...args: number[]) {
    if (this.phase !== 'test' || !Number.isInteger(code) || code < 0x25 || code > 0x2f)
      throw Error(msg('Open a hardware test first.'))
    this.send(frame([code, ...args]))
  }
  info() {
    this.send(frame([3]))
  }
  private write(bytes: number[]) {
    bytes.push(crc(bytes))
    this.send(frame(bytes))
  }
  private writeLine(n: number, yarn: number, last: boolean, bits: number[]) {
    if (this.formats) {
      let start = 0,
        end = bits.length
      while (end && bits[end - 1] === 0) end--
      while (start < end && bits[start] === 0) start++
      // A repeated prefix describes the entire bed, including a partial
      // final repeat. Require savings even if the new CRC needs escaping.
      if (this.formats & repeatingLines && end - start > bits.length / 2) {
        for (let period = 1; period <= bits.length / 2; period++) {
          let i = period
          while (i < bits.length && bits[i] === bits[i - period]) i++
          if (i === bits.length) {
            this.write([0x44, n, yarn, Number(last), ...bits.slice(0, period)])
            return
          }
        }
      }
      // Bit zero remains the final-pass flag. The upper bits are a byte offset.
      if (end - start < bits.length) {
        this.write([0x43, n, yarn, (start << 1) | Number(last), ...bits.slice(start, end)])
        return
      }
    }
    this.write([0x42, n, yarn, Number(last), ...bits])
  }
  receive(packet: number[]) {
    const [type, n] = packet
    const job = this.job
    if (packet.length < 2) return
    if (type === 0x84 && packet.length >= 10) {
      const carriage =
        [msg('Knit'), msg('Lace'), msg('Garter'), msg('Knit 270')][packet[7]] ??
        msg('Waiting for carriage')
      this.sensors = msg(
        '{0} · {1} · Hall {2} / {3}',
        carriage,
        packet[8],
        packet[3] * 256 + packet[4],
        packet[5] * 256 + packet[6],
      )
    }
    if (type === 0xee && this.testing)
      this.result = (
        this.result + Buffer.from(packet.slice(1)).toString().replaceAll('\0', '')
      ).slice(-4000)
    if (type === 0x84 && this.testing && n === 1) return
    if ((type === 0xc5 || type === 0xc1 || type === 0xc4 || type === 0x84) && n !== 0)
      throw Error(msg('Controller error 0x{0}. Stop and check the machine.', n.toString(16)))
    if (type === 0xc3 && this.phase === 'info') {
      if (n !== 6 || packet.length < 5) throw Error(msg('This machine needs AYAB API 6.'))
      const suffix = Buffer.from(packet.slice(5, 21)).toString().split('\0')[0]
      this.version = packet.slice(2, 5).join('.') + (suffix ? '-' + suffix : '')
      this.phase = 'init'
      this.write([5, job.machine])
    } else if (type === 0xc5 && this.phase === 'init') {
      this.phase = this.testing ? 'testing' : 'calibrate'
      if (this.testing) this.send(frame([4]))
    } else if (type === 0xc4 && this.phase === 'testing') this.phase = 'test'
    else if (type === 0x84 && this.phase === 'calibrate' && packet.length >= 10) {
      if (packet[7] > 3 || packet[9] > 1) return
      this.direction = packet[9] === 1 ? 1 : -1
      if (job.selectionDirection && job.selectionDirection !== this.direction)
        throw Error(
          msg(
            'Wrong side for recovery. Reconnect and make the selection pass from the {0}.',
            msg(job.selectionDirection === 1 ? 'left' : 'right'),
          ),
        )
      this.phase = 'start'
      this.write([1, job.left, job.right, job.flags | requested])
    } else if (type === 0xc1 && this.phase === 'start') {
      if (
        packet.length === 4 &&
        (packet[2] === compactLines || packet[2] === requested) &&
        packet[3] === crc(packet.slice(0, 3))
      )
        this.formats = packet[2]
      this.phase = 'select'
    } else if (type === 0x82 && ['select', 'knit', 'flush'].includes(this.phase)) {
      if (packet[2]) throw Error(msg('The controller reported a row error.'))
      if (n === ((this.line + 1) & 255) && (job.repeat || this.line + job.resume < job.passCount))
        this.line++
      else if (this.line < 0 || n !== (this.line & 255))
        throw Error(msg('Unexpected pass request. Stop and restart the job.'))
      const passIndex = job.resume + this.line
      const pass = passAt(job, passIndex)
      // Slip selects the same needles on both traverses. Cache only that
      // pair, keyed by absolute position so wrap and recovery are unambiguous.
      const pair = Math.floor(passIndex / 2)
      if (job.mode !== 'slip' || pair !== this.pair) {
        this.pairBits = mask(job, passIndex, pass)
        this.pair = pair
      }
      this.writeLine(n, pass?.yarn ?? 0, !pass, this.pairBits)
      this.phase = pass ? 'knit' : 'flush'
      // A final blank selects no needles while knitting the last pass.
      // Wait for the info response before allowing the port to close.
      if (!pass) this.info()
    } else if (type === 0xc3 && this.phase === 'flush') this.phase = 'last'
  }
}
