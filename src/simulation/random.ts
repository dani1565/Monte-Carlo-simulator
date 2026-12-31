import type { GeneratorVersion } from './types'

// SplitMix64 expands the 32-bit seed once. The sampling loop uses only 32-bit words.
function mix64(value: bigint): bigint {
  let z = BigInt.asUintN(64, value)
  z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n)
  z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94d049bb133111ebn)
  return z ^ (z >> 31n)
}

function rotateLeft(value: number, bits: number) {
  return (value << bits) | (value >>> (32 - bits))
}

export class SeededRandom {
  private a: number
  private b = 0
  private c = 0
  private d = 0
  private readonly legacy: boolean

  constructor(seed: number, generator: GeneratorVersion = 'xoshiro128ss-v1') {
    this.legacy = generator === 'xorshift32'
    if (this.legacy) {
      this.a = seed >>> 0 || 0x6d2b79f5
      return
    }
    const step = 0x9e3779b97f4a7c15n
    const first = mix64(BigInt(seed) + step)
    const second = mix64(BigInt(seed) + 2n * step)
    this.a = Number(first & 0xffffffffn)
    this.b = Number(first >> 32n)
    this.c = Number(second & 0xffffffffn)
    this.d = Number(second >> 32n)
  }

  next(): number {
    if (this.legacy) {
      let value = this.a
      value ^= value << 13
      value ^= value >>> 17
      value ^= value << 5
      this.a = value >>> 0
      return this.a / 4294967296
    }

    // Blackman & Vigna, xoshiro128** 1.1 (see docs/sources.md).
    const word = Math.imul(rotateLeft(Math.imul(this.b, 5), 7), 9) >>> 0
    const t = this.b << 9
    this.c ^= this.a
    this.d ^= this.b
    this.b ^= this.c
    this.a ^= this.d
    this.c ^= t
    this.d = rotateLeft(this.d, 11)
    // Midpoints exclude both 0 and 1, including for logarithmic transforms.
    return (word + 0.5) / 4294967296
  }

  normal(): number {
    const u = Math.max(this.next(), Number.EPSILON)
    const v = this.next()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }

  gamma(shape: number): number {
    if (shape < 1) {
      return this.gamma(shape + 1) * Math.pow(this.next(), 1 / shape)
    }
    const d = shape - 1 / 3
    const c = 1 / Math.sqrt(9 * d)
    while (true) {
      const normal = this.normal()
      const candidate = Math.pow(1 + c * normal, 3)
      if (candidate <= 0) continue
      const uniform = this.next()
      if (uniform < 1 - 0.0331 * Math.pow(normal, 4)) return d * candidate
      if (Math.log(uniform) < 0.5 * normal * normal + d * (1 - candidate + Math.log(candidate))) return d * candidate
    }
  }

  studentT(degreesOfFreedom: number): number {
    const chiSquare = 2 * this.gamma(degreesOfFreedom / 2)
    return this.normal() / Math.sqrt(chiSquare / degreesOfFreedom)
  }
}
