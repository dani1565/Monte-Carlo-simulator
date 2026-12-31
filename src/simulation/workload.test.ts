import { expect, it } from 'vitest'
import { DEFAULT_SIMULATION_PARAMS as defaults } from './defaults'
import { requiresManualRun } from './workload'

it('keeps ordinary runs automatic, including large short samples', () => {
  expect(requiresManualRun(defaults)).toBe(false)
  expect(requiresManualRun({ ...defaults, paths: 100000, years: 1, tradingDays: 1 })).toBe(false)
})

it('considers market draws, the number of comparisons and annual summaries', () => {
  const one = { ...defaults, leverages: [1] }
  const many = { ...defaults, leverages: [1, 2, 3, 4, 5, 6] }
  expect(requiresManualRun({ ...one, paths: 10000, years: 10, tradingDays: 250 })).toBe(false)
  expect(requiresManualRun({ ...one, paths: 10001, years: 10, tradingDays: 250 })).toBe(true)
  expect(requiresManualRun({ ...many, paths: 10000, years: 10, tradingDays: 200 })).toBe(false)
  expect(requiresManualRun({ ...many, paths: 10000, years: 10, tradingDays: 201 })).toBe(true)
  expect(requiresManualRun({ ...many, paths: 10000, years: 34, tradingDays: 1 })).toBe(true)
})
