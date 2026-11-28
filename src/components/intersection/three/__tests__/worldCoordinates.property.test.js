// Feature: realistic-intersection-visualization, Property 1: World Coordinate Round Trip
// Validates: Requirements 3.1, 3.2, 6.7

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import { C, WORLD, HEADING, laneCenter, stopLineAlong } from '../../../../utils/geometry.js'
import {
  APPROACHES,
  normalizeAngle,
  sceneToWorld,
  travelVectorForYaw,
  worldToScene,
  yawForTravelVector,
} from '../sceneGeometry.js'

describe('Property 1: World Coordinate Round Trip', () => {
  it('round-trips 200 generated positions in and around the world', () => {
    const rng = createRng('p1-round-trip')
    for (let i = 0; i < 200; i++) {
      const p = { x: rng.float(-60, WORLD + 60), y: rng.float(-60, WORLD + 60) }
      const back = sceneToWorld(worldToScene(p, rng.float(-1, 80)))
      expect(back.x).toBeCloseTo(p.x, 9)
      expect(back.y).toBeCloseTo(p.y, 9)
    }
  })

  it('maps the world centre to the scene origin and world +y to scene +z', () => {
    expect(worldToScene({ x: C, y: C })).toEqual([0, 0, 0])
    const [, , z] = worldToScene({ x: C, y: C + 10 })
    expect(z).toBe(10)
  })

  it('keeps lane and stop-line ordering for every approach', () => {
    for (const dir of APPROACHES) {
      const lane0 = laneCenter(dir, 0)
      const lane1 = laneCenter(dir, 1)
      const vertical = dir === 'north' || dir === 'south'
      const pick = (s) => (vertical ? s[0] : s[2])
      const s0 = pick(worldToScene(vertical ? { x: lane0, y: C } : { x: C, y: lane0 }))
      const s1 = pick(worldToScene(vertical ? { x: lane1, y: C } : { x: C, y: lane1 }))
      // Lane 0 stays nearer the centre line in scene space too.
      expect(Math.abs(s0)).toBeLessThan(Math.abs(s1))
      const line = stopLineAlong(dir)
      expect(Math.abs(line - C)).toBeGreaterThan(0)
    }
  })

  it('turns travel vectors into yaws and back, for every heading', () => {
    for (const dir of APPROACHES) {
      const v = travelVectorForYaw(yawForTravelVector(HEADING[dir]))
      expect(v.x).toBeCloseTo(HEADING[dir].x, 9)
      expect(v.y).toBeCloseTo(HEADING[dir].y, 9)
    }
  })

  it('normalises angles into (-pi, pi]', () => {
    const rng = createRng('p1-angles')
    for (let i = 0; i < 200; i++) {
      const a = rng.float(-40, 40)
      const n = normalizeAngle(a)
      expect(n).toBeGreaterThan(-Math.PI - 1e-12)
      expect(n).toBeLessThanOrEqual(Math.PI + 1e-12)
      expect(Math.cos(n)).toBeCloseTo(Math.cos(a), 9)
      expect(Math.sin(n)).toBeCloseTo(Math.sin(a), 9)
    }
  })
})
