import { useEffect, useRef, useState } from 'react'
import type { LeverageResult } from '../simulation/types'
import { samplePoints, leverageColor, toInvestmentMultiple } from './chartMath'

interface ChartProps {
  results: LeverageResult[]
  selected: number
  initialInvestment: number
}

function useCanvasSize() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState('')
  useEffect(() => {
    if (!ref.current) return
    const observer = new ResizeObserver(([{ contentRect }]) => {
      setSize(contentRect.width + 'x' + contentRect.height)
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}

function setupCanvas(canvas: HTMLCanvasElement) {
  const ratio = window.devicePixelRatio || 1
  const rect = canvas.getBoundingClientRect()
  canvas.width = rect.width * ratio
  canvas.height = rect.height * ratio
  const context = canvas.getContext('2d')!
  context.scale(ratio, ratio)
  return { context, width: rect.width, height: rect.height }
}

export function PathChart({ results, selected, initialInvestment }: ChartProps) {
  const [ref, size] = useCanvasSize()
  useEffect(() => {
    if (!ref.current || !results.length) return
    const { context: ctx, width, height } = setupCanvas(ref.current)
    const pad = { top: 22, right: 58, bottom: 36, left: 20 }
    const asMultiple = (value: number) => toInvestmentMultiple(value, initialInvestment)
    let maximum = 2
    for (const result of results) {
      for (const point of result.timeline) {
        maximum = Math.max(maximum, asMultiple(point.p95), asMultiple(point.mean))
      }
      if (result.leverage === selected) {
        for (const sample of result.samples.slice(0, 12)) {
          for (const value of sample.values) maximum = Math.max(maximum, asMultiple(value))
        }
      }
    }
    const transform = (value: number) => Math.log1p(value * 100)
    const maxLog = transform(maximum)
    const x = (year: number) => pad.right + (year / results[0].timeline.at(-1)!.year) * (width - pad.right - pad.left)
    const y = (value: number) => pad.top + (1 - transform(value) / maxLog) * (height - pad.top - pad.bottom)

    ctx.clearRect(0, 0, width, height)
    ctx.font = '11px Heebo, sans-serif'
    ctx.textAlign = 'right'
    ctx.strokeStyle = '#263532'
    ctx.fillStyle = '#79908a'
    const tickStep = Math.max(1, Math.ceil((Math.log10(maximum) + 2) / 8))
    const ticks = [0]
    for (let power = -1; power <= Math.log10(maximum); power += tickStep) ticks.push(10 ** power)
    for (const tick of ticks) {
      const position = y(tick)
      ctx.beginPath(); ctx.moveTo(pad.right, position); ctx.lineTo(width - pad.left, position); ctx.stroke()
      ctx.fillText(formatMultiple(tick), pad.right - 8, position + 4)
    }

    results.forEach((result) => {
      const color = leverageColor(result.leverage)
      const points = result.timeline
      ctx.globalAlpha = result.leverage === selected ? 1 : 0.42
      ctx.fillStyle = `${color}18`
      ctx.beginPath()
      points.forEach((point, index) => index ? ctx.lineTo(x(point.year), y(asMultiple(point.p75))) : ctx.moveTo(x(point.year), y(asMultiple(point.p75))))
      ;[...points].reverse().forEach((point) => ctx.lineTo(x(point.year), y(asMultiple(point.p25))))
      ctx.closePath(); ctx.fill()
      drawLine(ctx, points.map((point) => [x(point.year), y(asMultiple(point.median))]), color, 2.4)
      drawLine(ctx, points.map((point) => [x(point.year), y(asMultiple(point.mean))]), color, 1.2, [5, 4])
      if (result.leverage === selected) {
        result.samples.slice(0, 12).forEach((sample) => {
          drawLine(ctx, samplePoints(sample).map(([year, value]) => [x(year), y(asMultiple(value))]), sample.wipedOut ? '#ff6b72' : color, .55)
        })
      }
    })
    ctx.globalAlpha = 1
    ctx.fillStyle = '#79908a'; ctx.textAlign = 'center'
    for (let year = 0; year <= results[0].timeline.at(-1)!.year; year += Math.max(1, Math.ceil(results[0].timeline.at(-1)!.year / 5))) {
      ctx.fillText(`${year}`, x(year), height - 12)
    }
  }, [results, selected, initialInvestment, ref, size])
  return <canvas ref={ref} className="chart-canvas" aria-label="גרף מסלולי ההשקעה לאורך זמן" />
}

export function DistributionChart({ results, selected, initialInvestment }: ChartProps) {
  const [ref, size] = useCanvasSize()
  useEffect(() => {
    if (!ref.current || !results.length) return
    const result = results.find((item) => item.leverage === selected) ?? results[0]
    const { context: ctx, width, height } = setupCanvas(ref.current)
    const pad = { top: 20, right: 45, bottom: 42, left: 20 }
    const bins = result.histogram
    const maxCount = Math.max(1, result.wipedOutCount, ...bins.map((bin) => bin.count))
    const zeroWidth = 46
    const barWidth = (width - pad.right - pad.left - zeroWidth) / Math.max(1, bins.length)
    ctx.clearRect(0, 0, width, height)
    ctx.strokeStyle = '#263532'; ctx.fillStyle = '#79908a'; ctx.font = '11px Heebo, sans-serif'; ctx.textAlign = 'right'
    for (let i = 0; i <= 4; i += 1) {
      const y = pad.top + (i / 4) * (height - pad.top - pad.bottom)
      ctx.beginPath(); ctx.moveTo(pad.right, y); ctx.lineTo(width - pad.left, y); ctx.stroke()
      ctx.fillText(`${Math.round(maxCount * (1 - i / 4))}`, pad.right - 7, y + 4)
    }
    const drawBar = (index: number, count: number, color: string) => {
      const barHeight = (count / maxCount) * (height - pad.top - pad.bottom)
      ctx.fillStyle = color
      const left = index === 0 ? pad.right : pad.right + zeroWidth + (index - 1) * barWidth
      ctx.fillRect(left + 1, height - pad.bottom - barHeight, Math.max(1, (index === 0 ? zeroWidth : barWidth) - 2), barHeight)
    }
    drawBar(0, result.wipedOutCount, '#ff6b72')
    bins.forEach((bin, index) => drawBar(index + 1, bin.count, leverageColor(result.leverage)))
    ctx.fillStyle = '#9aaba7'; ctx.textAlign = 'center'
    ctx.fillText('מחיקה', pad.right + zeroWidth / 2, height - 18)
    if (bins.length) {
      ctx.textAlign = 'left'
      ctx.fillText(formatBoundary(bins[0].from, initialInvestment), pad.right + zeroWidth, height - 18)
      ctx.textAlign = 'right'
      ctx.fillText(formatBoundary(bins.at(-1)!.to, initialInvestment), width - pad.left, height - 18)
    }
  }, [results, selected, initialInvestment, ref, size])
  return <canvas ref={ref} className="chart-canvas histogram" aria-label="התפלגות השווי הסופי" />
}

function drawLine(ctx: CanvasRenderingContext2D, points: number[][], color: string, width: number, dash: number[] = []) {
  if (!points.length) return
  ctx.beginPath(); ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = width
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.stroke(); ctx.setLineDash([])
}

function formatBoundary(value: number, initialInvestment: number) {
  const multiple = toInvestmentMultiple(value, initialInvestment)
  return value > 0 && multiple < 1e-307 ? '<1e-307×' : formatMultiple(multiple)
}

function formatMultiple(value: number) {
  if (value === 0) return '0×'
  if (value < 0.01 || value >= 1e9) return value.toExponential(1) + '×'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(0)}M×`
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)}K×`
  if (value >= 10) return `${value.toFixed(0)}×`
  return `${value.toFixed(value < 1 ? 2 : 1)}×`
}
