import { Job, mask, passAt } from './pattern'

export function crc(data: number[]) {
  let hash = 0
  for (const value of data) {
    hash ^= value
    for (let j = 0; j < 8; j++) hash = (hash >> 1) ^ (hash & 1 ? 0x8c : 0)
  }
  return hash
}
export function frame(data: number[]) {
  return Buffer.from([
    192,
    ...data.flatMap((b) => (b === 192 ? [219, 220] : b === 219 ? [219, 221] : [b])),
    192,
  ])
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
      throw Error('Open a hardware test first.')
    this.send(frame([code, ...args]))
  }
  info() {
    this.send(frame([3]))
  }
  private write(bytes: number[]) {
    this.send(frame([...bytes, crc(bytes)]))
  }
  receive(packet: number[]) {
    const [type, n] = packet
    const job = this.job
    if (packet.length < 2) return
    if (type === 0x84 && packet.length >= 10) {
      const carriage = ['Knit', 'Lace', 'Garter', 'Knit 270'][packet[7]] ?? 'Waiting for carriage'
      this.sensors =
        carriage +
        ' · ' +
        packet[8] +
        ' · Hall ' +
        (packet[3] * 256 + packet[4]) +
        ' / ' +
        (packet[5] * 256 + packet[6])
    }
    if (type === 0xee && this.testing)
      this.result = (
        this.result + Buffer.from(packet.slice(1)).toString().replaceAll('\0', '')
      ).slice(-4000)
    if (type === 0x84 && this.testing && n === 1) return
    if ((type === 0xc5 || type === 0xc1 || type === 0xc4 || type === 0x84) && n !== 0)
      throw Error('Controller error 0x' + n.toString(16) + '. Stop and check the machine.')
    if (type === 0xc3 && this.phase === 'info') {
      if (n !== 6 || packet.length < 5) throw Error('This machine needs AYAB API 6.')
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
          'Wrong side for recovery. Reconnect and make the selection pass from the ' +
            (job.selectionDirection === 1 ? 'left' : 'right') +
            '.',
        )
      this.phase = 'start'
      this.write([1, job.left, job.right, job.flags])
    } else if (type === 0xc1 && this.phase === 'start') this.phase = 'select'
    else if (type === 0x82 && ['select', 'knit', 'flush'].includes(this.phase)) {
      if (packet[2]) throw Error('The controller reported a row error.')
      if (
        n === ((this.line + 1) & 255) &&
        (job.repeat || this.line + job.resume < job.passes.length)
      )
        this.line++
      else if (this.line < 0 || n !== (this.line & 255))
        throw Error('Unexpected pass request. Stop and restart the job.')
      const passIndex = job.resume + this.line
      const pass = passAt(job, passIndex)
      this.write([0x42, n, pass?.yarn ?? 0, pass ? 0 : 1, ...mask(job, passIndex)])
      this.phase = pass ? 'knit' : 'flush'
      // A final blank selects no needles while knitting the last pass.
      // Wait for the info response before allowing the port to close.
      if (!pass) this.info()
    } else if (type === 0xc3 && this.phase === 'flush') this.phase = 'last'
  }
}
