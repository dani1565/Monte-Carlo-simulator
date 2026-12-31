import { mean, percentile } from './statistics'

// The public number fields are rounded for display only. Never compound a
// rounded subnormal or use its rounded value to compute a ratio.
export function displayBalance(log: number) {
  return log === -Infinity ? 0 : Math.max(Number.MIN_VALUE, Math.exp(log))
}

// Scale by the largest value before averaging or interpolating in linear space.
export function logMean(sortedLogs: number[]) {
  const max = sortedLogs.at(-1)!
  if (max === -Infinity) return max
  return max + Math.log(mean(sortedLogs.map((log) => Math.exp(log - max))))
}

export function logPercentile(sortedLogs: number[], p: number) {
  const index = (sortedLogs.length - 1) * p
  const low = sortedLogs[Math.floor(index)]
  const high = sortedLogs[Math.ceil(index)]
  if (low === high) return low
  return high + Math.log(percentile([Math.exp(low - high), 1], index % 1))
}
