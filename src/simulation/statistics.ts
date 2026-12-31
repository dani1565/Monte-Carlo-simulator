import { tailObservationCount } from './statisticalReliability'
import type { HistogramBin } from './types'

export function mean(values: number[]): number {
  if (!values.length) return 0
  if (values.every((value) => value === values[0])) return values[0]
  // Kahan summation keeps rounding errors from accumulating over long samples.
  let sum = 0
  let correction = 0
  for (const value of values) {
    const adjusted = value - correction
    const next = sum + adjusted
    correction = (next - sum) - adjusted
    sum = next
  }
  return sum / values.length
}

export function percentile(sortedValues: number[], p: number): number {
  if (!sortedValues.length) return 0
  const index = (sortedValues.length - 1) * p
  const lower = Math.floor(index)
  const fraction = index - lower
  return sortedValues[lower] + (sortedValues[Math.min(lower + 1, sortedValues.length - 1)] - sortedValues[lower]) * fraction
}

export function expectedShortfall(sortedValues: number[], percentileValue: number): number {
  if (!sortedValues.length) return 0
  const count = tailObservationCount(sortedValues.length, percentileValue)
  return mean(sortedValues.slice(0, count))
}

export function expectedUpside(sortedValues: number[], percentileValue: number): number {
  if (!sortedValues.length) return 0
  const count = tailObservationCount(sortedValues.length, percentileValue)
  return mean(sortedValues.slice(-count))
}

export function createHistogram(values: number[], binCount = 28): HistogramBin[] {
  const positive = values.filter((value) => value > 0)
  return histogramFromLogs(positive.map(Math.log10), binCount)
}

export function histogramFromLogs(positive: number[], binCount = 28): HistogramBin[] {
  if (!positive.length) return []
  const minLog = positive.reduce((min, value) => Math.min(min, value), Infinity)
  const maxLog = positive.reduce((max, value) => Math.max(max, value), -Infinity)
  const span = Math.max(maxLog - minLog, 0.01)
  const bins = Array.from({ length: binCount }, (_, index) => ({
    from: Math.max(Number.MIN_VALUE, Math.pow(10, minLog + (index / binCount) * span)),
    to: Math.max(Number.MIN_VALUE, Math.pow(10, minLog + ((index + 1) / binCount) * span)),
    count: 0,
  }))
  positive.forEach((value) => {
    const index = Math.min(binCount - 1, Math.floor(((value - minLog) / span) * binCount))
    bins[Math.max(0, index)].count += 1
  })
  return bins
}
