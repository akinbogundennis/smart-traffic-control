// Feature: realistic-intersection-visualization, Property 5: Environmental Generation Is Deterministic and Clear of Traffic
// Validates: Requirements 3.8, 3.9, 3.10

import { describe, expect, it } from 'vitest'
import { C, HALF_ROAD } from '../../../../utils/geometry.js'
import { QUALITY, TIER_ORDER } from '../quality.js'
import { generateEnvironment } from '../sceneEnvironment.js'
import { SIDEWALK_W } from '../sceneGeometry.js'
import { hotspotBounds } from '../hotspots/hotspotDescriptors.js'
import { signalPolePositions } from '../signals/signalDescriptors.js'

const CASES = []
for (let i = 0; i < 40; i++) for (const tier of TIER_ORDER) CASES.push({ seed: `env-${i}`, tier })

const overlapsRect = (o, r) =>
  o.x + o.radius > r.x0 && o.x - o.radius < r.x1 && o.y + o.radius > r.y0 && o.y - o.radius < r.y1

describe('Property 5: Environmental Generation Is Deterministic and Clear of Traffic', () => {
  it(`is deterministic and clear for ${CASES.length} seed and tier combinations`, () => {
    const roadClear = HALF_ROAD + SIDEWALK_W
    const hotspots = ['north', 'south', 'east', 'west'].map(hotspotBounds)
    const poles = signalPolePositions()

    for (const { seed, tier } of CASES) {
      const a = generateEnvironment(tier, seed)
      expect(generateEnvironment(tier, seed)).toEqual(a)

      const q = QUALITY[tier]
      const count = (k) => a.filter((o) => o.kind === k).length
      expect(count('tree')).toBeLessThanOrEqual(q.trees)
      expect(count('shrub')).toBeLessThanOrEqual(q.shrubs)
      expect(count('building')).toBeLessThanOrEqual(q.buildings)

      for (const o of a) {
        for (const v of [o.x, o.y, o.radius, o.height]) expect(Number.isFinite(v)).toBe(true)
        // Off the roads, sidewalks and crosswalks (all lie within roadClear of an axis).
        expect(Math.abs(o.x - C) - o.radius).toBeGreaterThanOrEqual(roadClear)
        expect(Math.abs(o.y - C) - o.radius).toBeGreaterThanOrEqual(roadClear)
        for (const h of hotspots) expect(overlapsRect(o, h)).toBe(false)
        for (const p of poles) expect(Math.hypot(p.x - o.x, p.y - o.y)).toBeGreaterThan(o.radius)
        // Buildings stay well back so they cannot hide the intersection.
        if (o.kind === 'building') {
          expect(Math.abs(o.x - C)).toBeGreaterThan(190)
          expect(Math.abs(o.y - C)).toBeGreaterThan(190)
        }
      }

      // Nothing overlaps anything else.
      for (let i = 0; i < a.length; i++) {
        for (let j = i + 1; j < a.length; j++) {
          expect(Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y)).toBeGreaterThan(a[i].radius + a[j].radius)
        }
      }
    }
  })

  it('places some greenery at every tier', () => {
    for (const tier of TIER_ORDER) {
      const items = generateEnvironment(tier)
      expect(items.some((o) => o.kind === 'tree')).toBe(true)
      expect(items.some((o) => o.kind === 'building')).toBe(true)
    }
  })
})
