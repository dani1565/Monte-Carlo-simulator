import { describe, expect, it } from 'vitest'
import { createHistogram, expectedShortfall, expectedUpside, mean, percentile } from './statistics'

describe('כלים סטטיסטיים', () => {
  it('מחזיר אפס עבור קלט ריק', () => {
    expect(mean([])).toBe(0)
    expect(percentile([], 0.5)).toBe(0)
    expect(expectedShortfall([], 0.05)).toBe(0)
    expect(createHistogram([])).toEqual([])
  })

  it('מבצע אינטרפולציה בין ערכי אחוזון', () => {
    expect(percentile([0, 10], 0.25)).toBe(2.5)
    expect(percentile([0, 10], 0.75)).toBe(7.5)
  })

  it('כולל לפחות ערך אחד בחישוב CVaR', () => {
    expect(expectedShortfall([1, 2, 3], 0.01)).toBe(1)
  })

  it('מחשב את ממוצע התוצאות הטובות ביותר באחוז שנבחר', () => {
    expect(expectedUpside([1, 2, 3, 4, 5], 0.4)).toBe(4.5)
    expect(expectedUpside([1, 2, 3], 0.01)).toBe(3)
  })

  it('יוצר היסטוגרמה יציבה גם כאשר כל הערכים זהים', () => {
    const histogram = createHistogram([2, 2, 2], 4)
    expect(histogram).toHaveLength(4)
    expect(histogram.reduce((sum, bin) => sum + bin.count, 0)).toBe(3)
  })

  it('מפריד ערכי אפס מההיסטוגרמה החיובית', () => {
    const histogram = createHistogram([0, 0, 1, 2], 4)
    expect(histogram.reduce((sum, bin) => sum + bin.count, 0)).toBe(2)
  })
})

it("counts 7% of 100 as seven observations on both tails", () => {
  const values = Array.from({ length: 100 }, (_, i) => i)
  expect(expectedShortfall(values, 0.07)).toBe(3)
  expect(expectedUpside(values, 0.07)).toBe(96)
  expect(expectedUpside(values, 0.070001)).toBe(95.5)
})

it('bins tiny positive balances without moving them above 0.001', () => {
  const bins = createHistogram([0, 1e-10, 1e-7, 1e-4], 3)
  expect(bins[0].from).toBeCloseTo(1e-10, 15)
  expect(bins.map((bin) => bin.count)).toEqual([1, 1, 1])
})

it("keeps both tails equal to an identical balance near the reporting limit", () => {
  const balance = 999_999_999_750_714.5
  const finals = Array(100).fill(balance)
  expect(expectedUpside(finals, 0.05)).toBe(balance)
  expect(expectedShortfall(finals, 0.05)).toBe(balance)
})

it("does not lose small differences when summing a large upper tail", () => {
  const low = 999_999_999_750_714
  const finals = [...Array(87500).fill(low), ...Array(12500).fill(low + 2)]
  expect(expectedUpside(finals, 0.25)).toBe(low + 1)
})
