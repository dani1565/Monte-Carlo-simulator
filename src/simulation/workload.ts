import type { SimulationParams } from './types'

const MAX_AUTO_DRAWS = 25_000_000
const MAX_AUTO_DAILY_UPDATES = 120_000_000
const MAX_AUTO_YEARLY_BALANCES = 2_000_000

// Count market draws separately because the portfolios share a market path.
export function requiresManualRun(params: SimulationParams): boolean {
  const portfolios = params.leverages.length
  const pathYears = params.paths * params.years
  const draws = pathYears * params.tradingDays
  return draws > MAX_AUTO_DRAWS ||
    draws * portfolios > MAX_AUTO_DAILY_UPDATES ||
    pathYears * portfolios > MAX_AUTO_YEARLY_BALANCES
}
