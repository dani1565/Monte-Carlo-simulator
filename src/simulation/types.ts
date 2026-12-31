export type GeneratorVersion = 'xorshift32' | 'xoshiro128ss-v1'
export interface SimulationParams {
  generator: GeneratorVersion
  initialInvestment: number
  leverages: number[]
  years: number
  paths: number
  annualDrift: number
  annualVolatility: number
  degreesOfFreedom: number
  cvarPercentile: number
  positiveTailPercentile: number
  seed: number
  tradingDays: number
}

export interface TimePoint {
  year: number
  mean: number
  median: number
  p5: number
  p25: number
  p75: number
  p95: number
}

export interface SamplePath {
  wipedOut: boolean
  wipeoutYear?: number
  values: number[]
}

export interface HistogramBin {
  from: number
  to: number
  count: number
}

export interface LeverageResult {
  leverage: number
  wipeoutRate: number
  valueLimitExceededRate: number
  mean: number
  median: number
  cvar: number
  positiveTailAverage: number
  meanMedianRatio?: number
  annualizedMedian: number
  percentiles: { p5: number; p25: number; p75: number; p95: number }
  timeline: TimePoint[]
  samples: SamplePath[]
  histogram: HistogramBin[]
  wipedOutCount: number
  valueLimitExceededCount: number
}

export interface SimulationResult {
  params: SimulationParams
  results: LeverageResult[]
  portfolioValueLimit: number
  durationMs: number
}
