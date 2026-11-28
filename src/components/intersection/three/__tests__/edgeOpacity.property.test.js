// Feature: realistic-intersection-visualization, Property 12: Edge Opacity Hides Spawns and Removals
// Validates: Requirements 4.7, 6.8, 7.11

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import { WORLD, spawnAlong, exitAlong, toXY } from '../../../../utils/geometry.js'
import { FIXED_DT } from '../../../../utils/constants.js'
import { createEngine, injectEmergency, runFor, snapshot } from '../../../../simulation/SimulationEngine.js'
import { EDGE, edgeOpacity } from '../sceneGeometry.js'

const DIRS = ['north', 'south', 'east', 'west']

describe('Property 12: Edge Opacity Hides Spawns and Removals', () => {
  it('is 1 inside the world, falls monotonically outside, and is 0 at spawn and exit', () => {
    const rng = createRng('p12-points')
    for (let i = 0; i < 300; i++) {
      const p = { x: rng.float(0, WORLD), y: rng.float(0, WORLD) }
      expect(edgeOpacity(p)).toBe(1)
    }
    for (const dir of DIRS) {
      for (const lane of [0, 0.5, 1]) {
        expect(edgeOpacity(toXY(dir, spawnAlong(dir), lane))).toBe(0)
        expect(edgeOpacity(toXY(dir, exitAlong(dir), lane))).toBe(0)
      }
    }
    let prev = 1
    for (let out = 0; out <= EDGE.band; out += 0.5) {
      const o = edgeOpacity({ x: -out, y: 300 })
      expect(o).toBeLessThanOrEqual(prev)
      prev = o
    }
    expect(edgeOpacity({ x: -EDGE.fadeDistance, y: 300 })).toBe(0)
  })

  it.each([1, 2, 5])('never shows a vehicle appear or vanish at %ix speed', (speed) => {
    // Sample snapshots the way the UI does: about 30 per real second.
    const stepsPerSnapshot = Math.round((1 / 30) / FIXED_DT) * speed
    for (const seed of ['edge-a', 'edge-b', 'edge-c']) {
      const engine = createEngine({ mode: 'adaptive', totalRate: 1.2, seed })
      const last = new Map()
      let removals = 0
      let spawns = 0
      for (let s = 0; s < 1800 / speed; s++) {
        if (s === 30) injectEmergency(engine, DIRS[s % 4])
        runFor(engine, FIXED_DT * stepsPerSnapshot)
        const snap = snapshot(engine)
        const seen = new Set()
        for (const v of snap.vehicles) {
          seen.add(v.id)
          const pos = toXY(v.dir, v.along, v.lane)
          if (!last.has(v.id)) {
            spawns++
            expect(edgeOpacity(pos)).toBe(0) // fades in from invisible
          }
          last.set(v.id, pos)
        }
        for (const [id, pos] of last) {
          if (seen.has(id)) continue
          removals++
          expect(edgeOpacity(pos)).toBe(0) // already invisible when removed
          last.delete(id)
        }
      }
      expect(spawns).toBeGreaterThan(10)
      expect(removals).toBeGreaterThan(5)
    }
  })
})
