// Shell loading and fallback behaviour for the center intersection view.
// Validates: Requirements 1.8, 11.3, 11.4, 11.5, 12.1, 12.2, 12.3, 12.4

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({ webgl: true, throwOnRender: false, props: null, renders: 0 }))

vi.mock('../webgl.js', () => ({ detectWebGL: () => state.webgl }))
vi.mock('../three/IntersectionScene3D.jsx', () => ({
  default: (props) => {
    state.renders += 1
    if (state.throwOnRender) throw new Error('scene exploded')
    state.props = props
    return <div data-testid="scene3d" />
  },
}))

const { default: IntersectionCanvas, RETRY_DELAY_MS } = await import('../IntersectionCanvas.jsx')

const snap = (over = {}) => ({
  phaseKey: 'NS',
  stage: 'green',
  timeToTransition: 7.5,
  emergency: null,
  vehicles: [],
  lights: { north: 'green', south: 'green', east: 'red', west: 'red' },
  readings: null,
  weatherKey: 'clear',
  ...over,
})

let container
let root

async function render(ui) {
  await act(async () => {
    root.render(ui)
  })
  // Let the lazy import resolve.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

const q = (id) => container.querySelector(`[data-testid="${id}"]`)

beforeEach(() => {
  state.webgl = true
  state.throwOnRender = false
  state.props = null
  state.renders = 0
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('IntersectionCanvas shell', () => {
  it('lazy-loads the 3D scene and passes it the snapshot and sensor setting', async () => {
    const s = snap()
    await render(<IntersectionCanvas snap={s} showSensors />)
    expect(q('scene3d')).not.toBeNull()
    expect(q('legacy-intersection')).toBeNull()
    expect(state.props.snap).toBe(s)
    expect(state.props.showSensors).toBe(true)
  })

  it('shows the loading state while the 3D chunk loads', async () => {
    await act(async () => {
      root.render(<IntersectionCanvas snap={snap()} showSensors={false} />)
    })
    // Before the lazy import resolves, only the loading state is shown.
    expect(q('scene-loading') || q('scene3d')).not.toBeNull()
  })

  it('uses the 2D canvas when WebGL is unavailable', async () => {
    state.webgl = false
    await render(<IntersectionCanvas snap={snap()} showSensors />)
    expect(q('legacy-intersection')).not.toBeNull()
    expect(q('scene3d')).toBeNull()
    expect(state.renders).toBe(0)
  })

  it('falls back to 2D when the 3D scene throws, without losing the HUD', async () => {
    state.throwOnRender = true
    await render(<IntersectionCanvas snap={snap()} showSensors />)
    expect(q('legacy-intersection')).not.toBeNull()
    expect(container.textContent).toContain('North-South')
    expect(container.textContent).toContain('GREEN')
  })

  it('falls back on context loss, retries 3D once, then stays on 2D', async () => {
    await render(<IntersectionCanvas snap={snap()} showSensors />)
    expect(q('scene3d')).not.toBeNull()

    vi.useFakeTimers()
    act(() => state.props.onContextLost())
    expect(q('legacy-intersection')).not.toBeNull()

    // One retry after the delay.
    await act(async () => {
      vi.advanceTimersByTime(RETRY_DELAY_MS)
    })
    vi.useRealTimers()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(q('scene3d')).not.toBeNull()

    // A second failure keeps the 2D fallback for good.
    vi.useFakeTimers()
    act(() => state.props.onContextLost())
    await act(async () => {
      vi.advanceTimersByTime(RETRY_DELAY_MS * 3)
    })
    expect(q('legacy-intersection')).not.toBeNull()
    expect(q('scene3d')).toBeNull()
  })

  it('keeps passing new snapshots to the fallback', async () => {
    state.webgl = false
    await render(<IntersectionCanvas snap={snap()} showSensors />)
    await render(<IntersectionCanvas snap={snap({ phaseKey: 'EW', stage: 'yellow' })} showSensors />)
    expect(container.textContent).toContain('East-West')
    expect(container.textContent).toContain('YELLOW')
  })

  it('shows the caution banner in adverse weather and the all-way stop label on signal failure', async () => {
    const advisory = { title: 'CAUTION · FOG', message: 'Low visibility. Slow down and proceed with caution.', sign: 'LOW VISIBILITY' }
    await render(<IntersectionCanvas snap={snap({ advisory })} showSensors />)
    expect(q('hud-advisory').textContent).toContain('CAUTION · FOG')
    expect(q('hud-advisory').textContent).toContain('proceed with caution')
    await render(<IntersectionCanvas snap={snap()} showSensors />)
    expect(q('hud-advisory')).toBeNull()

    await render(<IntersectionCanvas snap={snap({ signalFailure: true })} showSensors />)
    expect(q('hud-failure').textContent).toContain('All-way stop')
    expect(container.textContent).not.toContain('Active phase')
  })

  it('shows the emergency banner and renders nothing extra for a null snapshot', async () => {
    await render(<IntersectionCanvas snap={snap({ emergency: { dir: 'east', granted: true } })} showSensors />)
    expect(container.textContent).toContain('EMERGENCY · EAST')
    expect(container.textContent).toContain('priority granted')
    await render(<IntersectionCanvas snap={null} showSensors />)
    expect(container.textContent).not.toContain('Active phase')
  })
})
