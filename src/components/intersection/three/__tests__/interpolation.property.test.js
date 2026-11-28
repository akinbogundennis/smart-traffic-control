// Feature: realistic-intersection-visualization, Property 8: Interpolation Preserves Identity, Bounds, and Endpoints
// Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import { HEADING } from '../../../../utils/geometry.js'
import {
  INTERVAL,
  acceptSnapshot,
  createFrameMap,
  evaluatePose,
  shortestAngleLerp,
} from '../vehicles/poseInterpolation.js'
import { normalizeAngle, yawForTravelVector } from '../sceneGeometry.js'

const yaw = (dir) => yawForTravelVector(HEADING[dir])
const desc = (id, x, y, dir) => ({ id, x, y, yaw: yaw(dir) })

describe('Property 8: Interpolation Preserves Identity, Bounds, and Endpoints', () => {
  it('shows a single snapshot as-is, without interpolation', () => {
    const fm = createFrameMap()
    acceptSnapshot(fm, [desc(1, 100, 200, 'north')], 0)
    for (const t of [0, 5, 50, 500]) {
      expect(evaluatePose(fm.entries.get(1), t)).toEqual({ x: 100, y: 200, yaw: yaw('north') })
    }
  })

  it('hits exact endpoints, clamps progress and never extrapolates (300 generated moves)', () => {
    const rng = createRng('p8-straight')
    const dirs = ['north', 'south', 'east', 'west']
    for (let i = 0; i < 300; i++) {
      const dir = dirs[rng.int(0, 3)]
      const fm = createFrameMap()
      const t0 = rng.float(0, 1e6)
      const a = desc(7, rng.float(0, 700), rng.float(0, 700), dir)
      const step = rng.float(0, 15)
      const b = { ...a, x: a.x + HEADING[dir].x * step, y: a.y + HEADING[dir].y * step }
      acceptSnapshot(fm, [a], t0)
      const dt = rng.float(5, 120)
      acceptSnapshot(fm, [b], t0 + dt)
      const e = fm.entries.get(7)

      expect(evaluatePose(e, t0 + dt)).toEqual({ x: a.x, y: a.y, yaw: a.yaw }) // progress 0
      expect(evaluatePose(e, t0 + dt - 50)).toEqual({ x: a.x, y: a.y, yaw: a.yaw }) // clamped below 0
      const end = { x: b.x, y: b.y, yaw: b.yaw }
      // At the boundary, timestamp rounding can leave progress a hair below 1.
      const atEnd = evaluatePose(e, t0 + dt + e.durationMs)
      expect(atEnd.x).toBeCloseTo(end.x, 6)
      expect(atEnd.y).toBeCloseTo(end.y, 6)
      // Once progress is clearly 1, the pose is the exact target and stays put.
      expect(evaluatePose(e, t0 + dt + e.durationMs + 1)).toEqual(end)
      expect(evaluatePose(e, t0 + dt + 1e7)).toEqual(end) // held, not extrapolated

      // Mid-way stays on the segment.
      const mid = evaluatePose(e, t0 + dt + e.durationMs * rng.next())
      const lo = (k) => Math.min(a[k], b[k]) - 1e-9
      const hi = (k) => Math.max(a[k], b[k]) + 1e-9
      expect(mid.x).toBeGreaterThanOrEqual(lo('x'))
      expect(mid.x).toBeLessThanOrEqual(hi('x'))
      expect(mid.y).toBeGreaterThanOrEqual(lo('y'))
      expect(mid.y).toBeLessThanOrEqual(hi('y'))

      expect(e.durationMs).toBeGreaterThanOrEqual(INTERVAL.minMs)
      expect(e.durationMs).toBeLessThanOrEqual(INTERVAL.maxMs)
    }
  })

  it('rounds turns through the corner and lands exactly on the new heading', () => {
    // A north-entering car turning east: it reaches the corner, then heads east.
    const fm = createFrameMap()
    acceptSnapshot(fm, [desc(3, 300, 380, 'north')], 0)
    acceptSnapshot(fm, [desc(3, 308, 390, 'west')], 33)
    const e = fm.entries.get(3)
    const corner = { x: 300, y: 390 }
    for (let k = 1; k < 10; k++) {
      const p = evaluatePose(e, 33 + (e.durationMs * k) / 10)
      // Inside the triangle (start, corner, end).
      expect(p.x).toBeGreaterThanOrEqual(300 - 1e-9)
      expect(p.x).toBeLessThanOrEqual(308 + 1e-9)
      expect(p.y).toBeGreaterThanOrEqual(380 - 1e-9)
      expect(p.y).toBeLessThanOrEqual(corner.y + 1e-9)
    }
    expect(evaluatePose(e, 33 + e.durationMs)).toEqual({ x: 308, y: 390, yaw: yaw('west') })
  })

  it('rotates along the shortest angle, including across -pi/pi', () => {
    const rng = createRng('p8-angles')
    for (let i = 0; i < 200; i++) {
      const a = rng.float(-Math.PI, Math.PI)
      const b = rng.float(-Math.PI, Math.PI)
      const total = Math.abs(normalizeAngle(b - a))
      const mid = shortestAngleLerp(a, b, 0.5)
      expect(Math.abs(normalizeAngle(mid - a))).toBeCloseTo(total / 2, 9)
      expect(normalizeAngle(shortestAngleLerp(a, b, 1) - b)).toBeCloseTo(0, 9)
    }
    // 3 to -3 radians goes the short way through pi, not through 0.
    const m = shortestAngleLerp(3, -3, 0.5)
    expect(Math.abs(m)).toBeGreaterThan(3)
  })

  it('matches by id only, places new ids at their latest pose and drops missing ids at once', () => {
    const fm = createFrameMap()
    acceptSnapshot(fm, [desc(1, 10, 10, 'west'), desc(2, 50, 50, 'west')], 0)
    acceptSnapshot(fm, [desc(2, 55, 50, 'west'), desc(9, 0, 360, 'west')], 33)
    expect([...fm.entries.keys()].sort()).toEqual([2, 9]) // 1 removed immediately
    const nine = fm.entries.get(9)
    expect(evaluatePose(nine, 33)).toEqual({ x: 0, y: 360, yaw: yaw('west') }) // no invented start
    expect(evaluatePose(fm.entries.get(2), 33)).toEqual({ x: 50, y: 50, yaw: yaw('west') })
  })

  it('keeps finite poses for duplicate, zero, delayed and resumed intervals', () => {
    for (const gap of [0, 0, 1, 33, 500, 60000]) {
      const fm = createFrameMap()
      acceptSnapshot(fm, [desc(1, 100, 100, 'south')], 1000)
      acceptSnapshot(fm, [desc(1, 100, 97, 'south')], 1000 + gap)
      const e = fm.entries.get(1)
      for (const t of [0, 1000, 1000 + gap, 1000 + gap + 10, 1e9]) {
        const p = evaluatePose(e, t)
        for (const v of [p.x, p.y, p.yaw]) expect(Number.isFinite(v)).toBe(true)
      }
    }
  })

  it('snaps instead of sliding across the map after a jump such as a reset', () => {
    const fm = createFrameMap()
    acceptSnapshot(fm, [desc(1, 0, 360, 'west')], 0)
    acceptSnapshot(fm, [desc(1, 600, 360, 'west')], 33)
    expect(evaluatePose(fm.entries.get(1), 34)).toEqual({ x: 600, y: 360, yaw: yaw('west') })
  })
})
