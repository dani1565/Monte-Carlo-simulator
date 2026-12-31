import { displayBalance, logMean, logPercentile } from './tinyBalances'
import { tailObservationCount } from './statisticalReliability'
import { validateSimulationParams } from './validation'
import { SeededRandom } from './random'
import { createHistogram, histogramFromLogs, expectedShortfall, expectedUpside, mean, percentile } from './statistics'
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
  const random = new SeededRandom(params.seed, params.generator)
  const values = params.leverages.map(() => new Float64Array(params.paths).fill(params.initialInvestment))
  const tiny = params.leverages.map(() => new Map<number, number>())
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
          const current = values[leverageIndex][path]
          let next = current * factor
          if (current < MIN_NORMAL || (next < MIN_NORMAL && factor > 0)) {
            const logs = tiny[leverageIndex]
            const log = (logs.get(path) ?? Math.log(current)) + Math.log(factor)
            next = displayBalance(log)
            if (factor > 0 && next < MIN_NORMAL) logs.set(path, log)
            else logs.delete(path)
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
      timelines[index].push(summaryPoint(year, values[index], tiny[index]))
      samples[index].forEach((sample, path) => sample.values.push(values[index][path]))
    })
    onProgress?.(year / params.years)
  }

  const results = params.leverages.map((leverage, index): LeverageResult => {
    const { sorted, logs, quantile, average } = summarize(values[index], tiny[index])
    const median = quantile(0.5)
    const medianLog = logs ? logPercentile(logs, 0.5) : Math.log(median)
    const wipedOutCount = wipedOut[index].reduce((sum, value) => sum + value, 0)
    const valueLimitExceededCount = valueLimitExceeded[index].reduce((sum, value) => sum + value, 0)
    return {
      leverage,
      wipeoutRate: wipedOutCount / params.paths,
      wipedOutCount,
      valueLimitExceededRate: valueLimitExceededCount / params.paths,
      valueLimitExceededCount,
      mean: average,
      median,
      cvar: logs ? displayBalance(logMean(logs.slice(0, tailObservationCount(params.paths, params.cvarPercentile))))
        : expectedShortfall(sorted, params.cvarPercentile),
      positiveTailAverage: logs ? displayBalance(logMean(logs.slice(-tailObservationCount(params.paths, params.positiveTailPercentile))))
        : expectedUpside(sorted, params.positiveTailPercentile),
      meanMedianRatio: logs && median > 0 ? Math.exp(logMean(logs) - medianLog) : undefined,
      annualizedMedian: median / params.initialInvestment < MIN_NORMAL
        ? Math.expm1((medianLog - Math.log(params.initialInvestment)) / params.years)
        : Math.pow(median / params.initialInvestment, 1 / params.years) - 1,
      percentiles: {
        p5: quantile(0.05), p25: quantile(0.25),
        p75: quantile(0.75), p95: quantile(0.95),
      },
      timeline: timelines[index],
      samples: samples[index],
      histogram: logs ? histogramFromLogs(logs.filter(Number.isFinite).map((log) => log / Math.LN10)) : createHistogram(sorted),
    }
  })
  return { params, results, portfolioValueLimit: MAX_PORTFOLIO_VALUE, durationMs: performance.now() - started }
}

function summarize(source: Float64Array, tiny?: Map<number, number>) {
  if (tiny?.size) {
    const logs = Array.from(source, (value, path) => tiny.get(path) ?? Math.log(value)).sort((a, b) => a - b)
    return { logs, sorted: undefined, average: displayBalance(logMean(logs)),
      quantile: (p: number) => displayBalance(logPercentile(logs, p)) }
  }
  const sorted = Array.from(source).sort((a, b) => a - b)
  return { sorted, average: mean(sorted), quantile: (p: number) => percentile(sorted, p) }
}

function summaryPoint(year: number, source: Float64Array, tiny?: Map<number, number>): TimePoint {
  const { average, quantile } = summarize(source, tiny)
  return {
    year, mean: average, median: quantile(0.5),
    p5: quantile(0.05), p25: quantile(0.25),
    p75: quantile(0.75), p95: quantile(0.95),
  }
}
