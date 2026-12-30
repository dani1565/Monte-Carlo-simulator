import { validateSimulationParams } from './validation'
import { SeededRandom } from './random'
import { createHistogram, expectedShortfall, expectedUpside, mean, percentile } from './statistics'
import type { LeverageResult, SamplePath, SimulationParams, SimulationResult, TimePoint } from './types'

const SAMPLE_COUNT = 32
const MAX_PORTFOLIO_VALUE = 1e15

// Smallest normal IEEE-754 double. Subnormal balances lose significant bits.
const MIN_NORMAL = 2 ** -1022

export function simulate(params: SimulationParams, onProgress?: (progress: number) => void): SimulationResult {
  const errors = validateSimulationParams(params)
  // Small deterministic samples are useful for research and unit tests.
  if (Number.isInteger(params.paths) && params.paths > 0 && params.paths < 100) delete errors.paths
  if (Object.keys(errors).length) throw new RangeError(Object.values(errors).join(' '))
  const started = performance.now()
  const random = new SeededRandom(params.seed)
  const values = params.leverages.map(() => new Float64Array(params.paths).fill(params.initialInvestment))
  const wipedOut = params.leverages.map(() => new Uint8Array(params.paths))
  const valueLimitExceeded = params.leverages.map(() => new Uint8Array(params.paths))
  const samples: SamplePath[][] = params.leverages.map(() =>
    Array.from({ length: Math.min(SAMPLE_COUNT, params.paths) }, () => ({ wipedOut: false, values: [params.initialInvestment] })),
  )
  const timelines: TimePoint[][] = params.leverages.map(() => [summaryPoint(0, new Float64Array(params.paths).fill(params.initialInvestment))])
  // A log/exp round trip can move an exact one-step loss off the wipeout boundary.
  const dailyDrift = params.tradingDays === 1
    ? params.annualDrift
    : Math.expm1(Math.log1p(params.annualDrift) / params.tradingDays)
  const dailyVolatility = params.annualVolatility / Math.sqrt(params.tradingDays)
  const tailScale = Math.sqrt((params.degreesOfFreedom - 2) / params.degreesOfFreedom)

  for (let year = 1; year <= params.years; year += 1) {
    for (let day = 0; day < params.tradingDays; day += 1) {
      for (let path = 0; path < params.paths; path += 1) {
        const indexReturn = Math.max(-1, dailyDrift + dailyVolatility * random.studentT(params.degreesOfFreedom) * tailScale)
        params.leverages.forEach((leverage, leverageIndex) => {
          if (wipedOut[leverageIndex][path]) return
          const factor = Math.max(0, 1 + leverage * indexReturn)
          const next = values[leverageIndex][path] * factor
          if (factor > 0 && next < MIN_NORMAL) {
            throw new RangeError('היתרה קטנה מטווח הדיוק המספרי. נסו תקופה קצרה יותר.')
          }
          if (factor === 0) {
            values[leverageIndex][path] = 0
            wipedOut[leverageIndex][path] = 1
            if (path < SAMPLE_COUNT) {
              samples[leverageIndex][path].wipedOut = true
              samples[leverageIndex][path].wipeoutYear = year - 1 + (day + 1) / params.tradingDays
            }
          } else {
            if (next > MAX_PORTFOLIO_VALUE) valueLimitExceeded[leverageIndex][path] = 1
            values[leverageIndex][path] = Math.min(next, MAX_PORTFOLIO_VALUE)
          }
        })
      }
    }
    params.leverages.forEach((_, index) => {
      timelines[index].push(summaryPoint(year, values[index]))
      samples[index].forEach((sample, path) => sample.values.push(values[index][path]))
    })
    onProgress?.(year / params.years)
  }

  const results = params.leverages.map((leverage, index): LeverageResult => {
    const finals = Array.from(values[index]).sort((a, b) => a - b)
    const median = percentile(finals, 0.5)
    const wipedOutCount = wipedOut[index].reduce((sum, value) => sum + value, 0)
    const valueLimitExceededCount = valueLimitExceeded[index].reduce((sum, value) => sum + value, 0)
    return {
      leverage,
      wipeoutRate: wipedOutCount / params.paths,
      wipedOutCount,
      valueLimitExceededRate: valueLimitExceededCount / params.paths,
      valueLimitExceededCount,
      mean: mean(finals),
      median,
      cvar: expectedShortfall(finals, params.cvarPercentile),
      positiveTailAverage: expectedUpside(finals, params.positiveTailPercentile),
      annualizedMedian: median > 0 ? Math.pow(median / params.initialInvestment, 1 / params.years) - 1 : -1,
      percentiles: {
        p5: percentile(finals, 0.05), p25: percentile(finals, 0.25),
        p75: percentile(finals, 0.75), p95: percentile(finals, 0.95),
      },
      timeline: timelines[index],
      samples: samples[index],
      histogram: createHistogram(finals),
    }
  })
  return { params, results, portfolioValueLimit: MAX_PORTFOLIO_VALUE, durationMs: performance.now() - started }
}

function summaryPoint(year: number, source: Float64Array): TimePoint {
  const sorted = Array.from(source).sort((a, b) => a - b)
  return {
    year, mean: mean(sorted), median: percentile(sorted, 0.5),
    p5: percentile(sorted, 0.05), p25: percentile(sorted, 0.25),
    p75: percentile(sorted, 0.75), p95: percentile(sorted, 0.95),
  }
}
