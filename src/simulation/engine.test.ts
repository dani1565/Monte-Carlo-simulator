import { describe, expect, it, vi } from 'vitest'
import { SeededRandom } from './random'
import { simulate } from './engine'
import { expectedShortfall, percentile } from './statistics'
import { DEFAULT_SIMULATION_PARAMS } from './defaults'

describe('מנוע הסימולציה', () => {
  it('משחזר רצף אקראי לפי seed', () => {
    const first = new SeededRandom(42)
    const second = new SeededRandom(42)
    expect(Array.from({ length: 10 }, () => first.next())).toEqual(Array.from({ length: 10 }, () => second.next()))
  })

  it('מחשב אחוזון ו-CVaR', () => {
    const values = [0, 1, 2, 3, 4]
    expect(percentile(values, 0.5)).toBe(2)
    expect(expectedShortfall(values, 0.4)).toBe(0.5)
  })

  it('מחשב ממוצע של הזנב החיובי לפי אחוז שנבחר', () => {
    const result = simulate({ ...DEFAULT_SIMULATION_PARAMS, initialInvestment: 100, leverages: [1], years: 1, paths: 100, annualDrift: 0, annualVolatility: 0 })
    expect(result.results[0].positiveTailAverage).toBe(100)
  })

  it('אינו מוחק תיק רק מפני שירד מתחת לסף מלאכותי', () => {
    const result = simulate({
      ...DEFAULT_SIMULATION_PARAMS,
      leverages: [1], years: 1, paths: 1, annualDrift: -0.9, annualVolatility: 0,
      degreesOfFreedom: 5, cvarPercentile: 0.05, seed: 7,
    })
    expect(result.results[0].median).toBeGreaterThan(0)
    expect(result.results[0].wipeoutRate).toBe(0)
  })

  it('משתמש בסכום ההתחלתי כערך הבסיס', () => {
    const result = simulate({ ...DEFAULT_SIMULATION_PARAMS, initialInvestment: 250_000, leverages: [1], years: 1, paths: 1, annualDrift: 0, annualVolatility: 0 })
    expect(result.results[0].timeline[0].median).toBe(250_000)
    expect(result.results[0].median).toBe(250_000)
    expect(result.results[0].annualizedMedian).toBe(0)
  })

  it('ממיר תשואה שנתית לרכיב יומי שנצבר בדיוק לתשואה השנתית שהוגדרה', () => {
    const params = { ...DEFAULT_SIMULATION_PARAMS, initialInvestment: 100, leverages: [1], years: 1, paths: 1, annualDrift: 0.12, annualVolatility: 0 }
    expect(simulate({ ...params, tradingDays: 1 }).results[0].median).toBeCloseTo(112)
    expect(simulate({ ...params, tradingDays: 2 }).results[0].median).toBeCloseTo(112)
    expect(simulate({ ...params, tradingDays: 252 }).results[0].median).toBeCloseTo(112)
  })

  it('צובר את רכיב התשואה השנתי בדיוק גם בתשואה שלילית ולאורך מספר שנים', () => {
    const result = simulate({
      ...DEFAULT_SIMULATION_PARAMS,
      initialInvestment: 100,
      leverages: [1],
      years: 3,
      paths: 1,
      annualDrift: -0.2,
      annualVolatility: 0,
      tradingDays: 252,
    })

    expect(result.results[0].median).toBeCloseTo(100 * 0.8 ** 3)
    expect(result.results[0].annualizedMedian).toBeCloseTo(-0.2)
  })

  it('מתייחס לתשואה שנתית של ‎-100% כגבול של אובדן מלא', () => {
    const result = simulate({
      ...DEFAULT_SIMULATION_PARAMS,
      initialInvestment: 100,
      leverages: [1],
      years: 1,
      paths: 1,
      annualDrift: -1,
      annualVolatility: 0,
      tradingDays: 252,
    })

    expect(result.results[0].median).toBe(0)
    expect(result.results[0].wipeoutRate).toBe(1)
  })

  it('משאיר תיק שנמחק באופן טבעי באפס', () => {
    const result = simulate({
      ...DEFAULT_SIMULATION_PARAMS,
      leverages: [5], years: 1, paths: 100, annualDrift: -1, annualVolatility: 0,
      degreesOfFreedom: 5, cvarPercentile: 0.05, seed: 7,
    })
    expect(result.results[0].wipeoutRate).toBe(1)
    expect(result.results[0].median).toBe(0)
  })

  it('חוסם תשואת מדד יומית ב־‎-100% לפני החלת המינוף', () => {
    const studentT = vi.spyOn(SeededRandom.prototype, 'studentT').mockReturnValue(-10)
    const result = simulate({
      ...DEFAULT_SIMULATION_PARAMS,
      initialInvestment: 100,
      leverages: [0.5, 1, 2],
      years: 1,
      paths: 1,
      annualDrift: 0,
      annualVolatility: 1,
      tradingDays: 1,
    })

    expect(result.results[0].median).toBe(50)
    expect(result.results[0].wipeoutRate).toBe(0)
    expect(result.results[1].median).toBe(0)
    expect(result.results[1].wipeoutRate).toBe(1)
    expect(result.results[2].median).toBe(0)
    expect(result.results[2].wipeoutRate).toBe(1)
    studentT.mockRestore()
  })

  it('צורך הגרלת Student-t אחת לכל מסלול ויום גם כאשר התשואה נחסמת', () => {
    const studentT = vi.spyOn(SeededRandom.prototype, 'studentT').mockReturnValue(-200)

    simulate({
      ...DEFAULT_SIMULATION_PARAMS,
      leverages: [0.5, 1, 2],
      years: 1,
      paths: 100,
      tradingDays: 2,
    })

    expect(studentT).toHaveBeenCalledTimes(200)
    studentT.mockRestore()
  })

  it('מדווח פעם אחת על כל מסלול שעבר את תקרת החישוב ובנפרד לכל מינוף', () => {
    const result = simulate({
      ...DEFAULT_SIMULATION_PARAMS,
      initialInvestment: 100_000,
      leverages: [1, 20],
      years: 20,
      paths: 100,
      annualDrift: 1,
      annualVolatility: 0,
      tradingDays: 1,
    })

    expect(result.portfolioValueLimit).toBe(1e15)
    expect(result.results[0].valueLimitExceededCount).toBe(0)
    expect(result.results[0].valueLimitExceededRate).toBe(0)
    expect(result.results[1].valueLimitExceededCount).toBe(100)
    expect(result.results[1].valueLimitExceededRate).toBe(1)
    expect(result.results[1].median).toBe(1e15)
  })
})

it('records a first-day wipeout at the end of that trading day', () => {
  const [r] = simulate({ ...DEFAULT_SIMULATION_PARAMS, paths: 100, years: 1,
    tradingDays: 4, annualDrift: -1, annualVolatility: 0 }).results
  expect(r.samples[0].wipeoutYear).toBe(0.25)
})

it('rejects invalid model inputs before entering the random sampler', () => {
  expect(() => simulate({ ...DEFAULT_SIMULATION_PARAMS, paths: 100, years: 1, tradingDays: 1, degreesOfFreedom: 2 })).toThrow()
})

it('שומר על יתרה חיובית ועל התשואה השנתית גם מתחת לטווח הייצוג', () => {
  const [result] = simulate({ ...DEFAULT_SIMULATION_PARAMS, paths: 100, years: 100, leverages: [1],
    annualDrift: -0.99999, annualVolatility: 0, tradingDays: 1 }).results
  expect(result.wipedOutCount).toBe(0)
  expect(result.median).toBeGreaterThan(0)
  expect(result.cvar).toBeGreaterThan(0)
  expect(result.meanMedianRatio).toBe(1)
  expect(result.annualizedMedian).toBeCloseTo(-0.99999, 12)
  expect(result.histogram[0].count).toBe(100)
})

it('מאפשר התאוששות אחרי יתרה זעירה ומזהה מחיקה מאוחרת רק בגורם אפס', () => {
  let draw = 0
  const random = vi.spyOn(SeededRandom.prototype, 'studentT').mockImplementation(() => {
    const day = Math.floor(draw++ / 2)
    const change = day < 1100 ? -0.5 : day === 1100 && draw % 2 === 0 ? -1 : 1
    return change * Math.sqrt(22) / Math.sqrt(0.5)
  })
  try {
    const [result] = simulate({ ...DEFAULT_SIMULATION_PARAMS, initialInvestment: 1, paths: 2,
      years: 100, tradingDays: 22, leverages: [1], degreesOfFreedom: 4,
      annualDrift: 0, annualVolatility: 1 }).results
    expect(result.samples[0].values.at(-1)).toBeCloseTo(1, 9)
    expect(result.samples[1].wipeoutYear).toBe(50 + 1 / 22)
    expect(result.wipedOutCount).toBe(1)
  } finally {
    random.mockRestore()
  }
})

it('wipes out exactly at a 25% one-step loss with 4x leverage, but not just below it', () => {
  const p = { ...DEFAULT_SIMULATION_PARAMS, paths: 100, years: 1, tradingDays: 1,
    leverages: [4], annualVolatility: 0 }
  expect(simulate({ ...p, annualDrift: -0.25 }).results[0].wipedOutCount).toBe(100)
  expect(simulate({ ...p, annualDrift: -0.24999999999999997 }).results[0].wipedOutCount).toBe(0)
})

it('משלים מאה מסלולים כשיתרה חיובית אחת בלבד קטנה מהטווח הנורמלי', () => {
  const [base, leveraged] = simulate({ ...DEFAULT_SIMULATION_PARAMS, initialInvestment: 100,
    paths: 100, years: 100, leverages: [1, 2], annualDrift: -0.967,
    annualVolatility: 0.25, degreesOfFreedom: 100, generator: 'xorshift32', seed: 2026, tradingDays: 252 }).results
  expect(base.wipedOutCount).toBe(0)
  expect(leveraged.wipedOutCount).toBe(0)
  expect(leveraged.samples[5].values.at(-1)).toBeGreaterThan(0)
  expect(leveraged.samples[5].values.at(-1)).toBeLessThan(2 ** -1022)
  expect(leveraged.histogram.reduce((sum, bin) => sum + bin.count, 0)).toBe(100)
})
