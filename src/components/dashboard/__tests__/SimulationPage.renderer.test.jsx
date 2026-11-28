// The dashboard keeps its layout and wiring around the new renderer.
// Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9, 12.4

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const seen = vi.hoisted(() => ({ renderer: [] }))

vi.mock('../../intersection/IntersectionCanvas.jsx', () => ({
  default: (props) => {
    seen.renderer.push(props)
    return <div data-testid="renderer" />
  },
}))
vi.mock('../../controls/ControlPanel.jsx', () => ({
  default: (props) => (
    <button data-testid="controls" onClick={() => props.onToggleSensors(!props.showSensors)}>
      controls
    </button>
  ),
}))
vi.mock('../LiveMetrics.jsx', () => ({ default: () => <div data-testid="metrics" /> }))
vi.mock('../../analytics/LiveCharts.jsx', () => ({ default: () => <div data-testid="charts" /> }))
vi.mock('../EventLog.jsx', () => ({ default: () => <div data-testid="log" /> }))

const { default: SimulationPage } = await import('../SimulationPage.jsx')

let container
let root

beforeEach(async () => {
  seen.renderer = []
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root.render(<SimulationPage />))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SimulationPage with the new renderer', () => {
  it('keeps controls, renderer and metrics in the grid, with charts and log below', () => {
    const order = [...container.querySelectorAll('[data-testid]')].map((el) => el.dataset.testid)
    expect(order).toEqual(['controls', 'renderer', 'metrics', 'charts', 'log'])
  })

  it('passes the renderer only the snapshot and sensor setting', () => {
    const props = seen.renderer.at(-1)
    expect(Object.keys(props).sort()).toEqual(['showSensors', 'snap'])
    expect(props.snap).toBeTruthy()
    expect(props.showSensors).toBe(true)
  })

  it('updates the renderer when the sensor toggle changes, without remounting the page', async () => {
    const controls = container.querySelector('[data-testid="controls"]')
    await act(async () => controls.click())
    expect(seen.renderer.at(-1).showSensors).toBe(false)
    expect(container.querySelector('[data-testid="controls"]')).toBe(controls)
  })
})
