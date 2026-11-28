// Feature: realistic-intersection-visualization, Property 10: Hotspot Rendering Matches Shared Semantics
// Validates: Requirements 8.5, 8.6, 8.7, 8.8, 8.9, 8.10

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import { HOTSPOT } from '../../../../utils/constants.js'
import { gapToStopLine, inHotspot, laneCenter, travelAxis } from '../../../../utils/geometry.js'
import { hotspotBounds, hotspotDescriptors, hotspotLabel, hotspotState } from '../hotspots/hotspotDescriptors.js'

const DIRS = ['north', 'south', 'east', 'west']

// The world point of a vehicle front bumper, for a given gap to the stop line.
function frontAt(dir, gap, lane, length = 22) {
  // Solve gapToStopLine(dir, along, length) = gap for along.
  const probe = 350
  const base = gapToStopLine(dir, probe, length)
  const sign = dir === 'north' || dir === 'west' ? 1 : -1
  const along = probe + sign * (base - gap)
  const front = along + sign * (length / 2)
  const cross = laneCenter(dir, lane)
  return { along, point: travelAxis(dir) === 'y' ? { x: cross, y: front } : { x: front, y: cross } }
}

const inside = (b, p) => p.x >= b.x0 - 1e-9 && p.x <= b.x1 + 1e-9 && p.y >= b.y0 - 1e-9 && p.y <= b.y1 + 1e-9

describe('Property 10: Hotspot Rendering Matches Shared Semantics', () => {
  it('draws nothing while hidden, and one zone per approach when shown', () => {
    const readings = Object.fromEntries(DIRS.map((d) => [d, { hotspotCount: 1 }]))
    expect(hotspotDescriptors(readings, false)).toEqual([])
    expect(hotspotDescriptors(null, true)).toEqual([])
    const shown = hotspotDescriptors(readings, true)
    expect(shown.map((z) => z.dir).sort()).toEqual([...DIRS].sort())
  })

  it.each(DIRS)('makes the %s zone exactly HOTSPOT.length long and agree with inHotspot', (dir) => {
    const b = hotspotBounds(dir)
    const along = travelAxis(dir) === 'y' ? b.y1 - b.y0 : b.x1 - b.x0
    expect(along).toBe(HOTSPOT.length)

    // The visual zone contains a front bumper exactly when the logical check does.
    for (const lane of [0, 1]) {
      for (const gap of [1, 50, HOTSPOT.length - 0.01, HOTSPOT.length, HOTSPOT.length + 0.5, 150]) {
        const { along: a, point } = frontAt(dir, gap, lane)
        const logical = inHotspot({ dir, along: a, length: 22 })
        expect(inside(b, point)).toBe(logical)
      }
    }
  })

  it('maps 300 generated readings to the right state and label', () => {
    const rng = createRng('p10-readings')
    for (let i = 0; i < 300; i++) {
      const dir = DIRS[rng.int(0, 3)]
      const count = rng.int(0, 4)
      const stopped = count === 0 ? 0 : rng.int(0, count)
      const pick = rng.int(0, 2)
      const dwell = stopped === 0 ? 0 : [HOTSPOT.minDwell - 0.01, HOTSPOT.minDwell, HOTSPOT.minDwell + 2][pick]
      const r = { hotspotCount: count, hotspotStopped: stopped, hotspotDwell: dwell }
      const want = stopped > 0 && dwell >= HOTSPOT.minDwell ? 'request' : count > 0 ? 'occupied' : 'idle'
      expect(hotspotState(r)).toBe(want)
      const label = hotspotLabel(dir, r)
      expect(label.startsWith(`${dir[0].toUpperCase()} hotspot`)).toBe(true)
      expect(label.endsWith(stopped > 0 ? `${dwell.toFixed(1)}s` : `${count}`)).toBe(true)
    }
  })
})
