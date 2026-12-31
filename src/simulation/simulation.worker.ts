/// <reference lib="webworker" />
import { simulate } from './engine'
import type { SimulationParams } from './types'

self.onmessage = (event: MessageEvent<SimulationParams>) => {
  try {
    const result = simulate(event.data, (progress) => self.postMessage({ type: 'progress', progress }))
    self.postMessage({ type: 'result', result })
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof RangeError ? error.message : 'החישוב נכשל. נסו שוב.' })
  }
}

export {}
