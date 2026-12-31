import { expect, it } from 'vitest'
import { SeededRandom } from './random'
import { simulate } from './engine'
import { DEFAULT_SIMULATION_PARAMS as defaults } from './defaults'

it('reproduces the pre-versioning stream, including the old zero alias', () => {
  const rng = new SeededRandom(0, 'xorshift32')
  expect(Array.from({ length: 5 }, () => rng.next() * 2 ** 32))
    .toEqual([1085196063, 2447379481, 2618286376, 1701901981, 265159372])
})

// Independent integer reference using the published xoshiro128** transition.
it.each([
  [0, [3737715805, 2584255861, 2876756834, 3286328325, 1553311962, 1625202774]],
  [2026, [1032183117, 3932207154, 128566115, 119217151, 3522416841, 2018964209]],
  [4294967295, [331202089, 2303545133, 2732085799, 1755962312, 20464611, 435992899]],
] as const)('matches xoshiro128** reference words for seed %i', (seed, words) => {
  const rng = new SeededRandom(seed, 'xoshiro128ss-v1')
  expect(words.map(() => rng.next() * 2 ** 32 - 0.5)).toEqual(words)
})

it('routes each scenario to its own generator and preserves old market paths', () => {
  expect(defaults.generator).toBe('xoshiro128ss-v1')
  const params = {
    ...defaults, paths: 100, years: 3, tradingDays: 4, initialInvestment: 1000,
    degreesOfFreedom: 5, leverages: [1],
  }
  const legacy = simulate({ ...params, generator: 'xorshift32' }).results[0]
  expect(legacy.median).toBeCloseTo(1320.936616084272, 9)
  // Same fixture in both simulators: 1× leverage and zero withdrawals.
  expect(simulate(params).results[0].median).toBeCloseTo(1258.5958530470398, 9)
  const zero = simulate({ ...params, seed: 0 }).results
  expect(zero[0].median).toBeCloseTo(1301.576505385889, 9)
  expect(zero).toEqual(simulate({ ...params, seed: 0 }).results)
  expect(zero).not.toEqual(simulate({ ...params, seed: 0x6d2b79f5 }).results)
})
