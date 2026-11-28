// Feature: realistic-intersection-visualization, Property 4: Road Markings Preserve Lane Semantics
// Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.7

import { describe, expect, it } from 'vitest'
import { C, WORLD, HALF_ROAD, STOP, STOP_LINE, HEADING, laneCenter } from '../../../../utils/geometry.js'
import {
  APPROACHES,
  ARROW_SETBACK,
  CROSSWALK,
  arrowDescriptors,
  asphaltRects,
  driverLeft,
  inboundSpan,
  markingRects,
  sidewalkRects,
} from '../sceneGeometry.js'

const inWorld = (r) => r.x0 >= 0 && r.y0 >= 0 && r.x1 <= WORLD && r.y1 <= WORLD
const dist = (dir, r) => {
  // Distance range of a leg rectangle from the centre, along that leg.
  if (dir === 'north') return [C - r.y1, C - r.y0]
  if (dir === 'south') return [r.y0 - C, r.y1 - C]
  if (dir === 'west') return [C - r.x1, C - r.x0]
  return [r.x0 - C, r.x1 - C]
}
const cross = (dir, r) => (dir === 'north' || dir === 'south' ? [r.x0, r.x1] : [r.y0, r.y1])
const legOf = (r) => {
  if (r.y1 <= C - STOP + 1e-9) return 'north'
  if (r.y0 >= C + STOP - 1e-9) return 'south'
  if (r.x1 <= C - STOP + 1e-9) return 'west'
  if (r.x0 >= C + STOP - 1e-9) return 'east'
  return null
}

describe('Property 4: Road Markings Preserve Lane Semantics', () => {
  const arrows = arrowDescriptors()
  const { white, yellow } = markingRects()

  it('draws exactly one straight-left arrow in lane 0 and one straight-right in lane 1 per approach', () => {
    expect(arrows).toHaveLength(8)
    for (const dir of APPROACHES) {
      const mine = arrows.filter((a) => a.dir === dir)
      expect(mine.map((a) => `${a.lane}:${a.turn}`).sort()).toEqual(['0:left', '1:right'])
    }
  })

  it.each(arrowDescriptors())('centres the $dir lane $lane arrow on its lane and points it correctly', (a) => {
    const vertical = a.dir === 'north' || a.dir === 'south'
    const along = vertical ? a.anchor.y : a.anchor.x
    const across = vertical ? a.anchor.x : a.anchor.y
    expect(across).toBe(laneCenter(a.dir, a.lane))
    expect(Math.abs(along - C)).toBe(ARROW_SETBACK)

    // The shaft tip points along travel, toward the intersection.
    const tip = a.shaft[0]
    const f = HEADING[a.dir]
    const fx = (tip.x - a.anchor.x) / Math.hypot(tip.x - a.anchor.x, tip.y - a.anchor.y)
    const fy = (tip.y - a.anchor.y) / Math.hypot(tip.x - a.anchor.x, tip.y - a.anchor.y)
    expect(fx).toBeCloseTo(f.x, 9)
    expect(fy).toBeCloseTo(f.y, 9)

    // The branch tip points to the driver's left for lane 0, right for lane 1.
    const left = driverLeft(f)
    const want = a.turn === 'left' ? left : { x: -left.x, y: -left.y }
    const bx = a.tip.x - a.anchor.x
    const by = a.tip.y - a.anchor.y
    const n = Math.hypot(bx, by)
    expect(bx / n).toBeCloseTo(want.x, 9)
    expect(by / n).toBeCloseTo(want.y, 9)
  })

  it('places one stop bar per approach on the inbound half, ahead of the bumper stop line', () => {
    for (const dir of APPROACHES) {
      const [a, b] = inboundSpan(dir)
      const bars = white.filter((r) => {
        if (legOf(r) !== dir) return false
        const [c0, c1] = cross(dir, r)
        const [d0, d1] = dist(dir, r)
        return c0 === a && c1 === b && d1 - d0 < 6
      })
      expect(bars).toHaveLength(1)
      const [d0, d1] = dist(dir, bars[0])
      expect(d1).toBeLessThanOrEqual(STOP_LINE)
      expect(d0).toBeGreaterThan(CROSSWALK.outer)
    }
  })

  it('places a full-width crosswalk on every approach between the box and the stop bar', () => {
    for (const dir of APPROACHES) {
      const stripes = white.filter((r) => {
        if (legOf(r) !== dir) return false
        const [d0, d1] = dist(dir, r)
        return d0 === CROSSWALK.inner && d1 === CROSSWALK.outer
      })
      expect(stripes).toHaveLength(12)
      const spans = stripes.map((r) => cross(dir, r))
      expect(Math.min(...spans.map((s) => s[0]))).toBeGreaterThanOrEqual(C - HALF_ROAD)
      expect(Math.max(...spans.map((s) => s[1]))).toBeLessThanOrEqual(C + HALF_ROAD)
      expect(CROSSWALK.inner).toBeGreaterThanOrEqual(STOP)
    }
  })

  it('runs a double yellow centre line on every leg', () => {
    for (const dir of APPROACHES) {
      const lines = yellow.filter((r) => legOf(r) === dir)
      expect(lines).toHaveLength(2)
      const [c0] = cross(dir, lines[0])
      const [c1] = cross(dir, lines[1])
      expect(Math.sign(c0 - C)).not.toBe(Math.sign(c1 - C))
    }
  })

  it('ends every road surface and marking at the world boundary', () => {
    for (const r of [...asphaltRects(), ...white, ...yellow]) expect(inWorld(r)).toBe(true)
    const { walks, curbs } = sidewalkRects()
    for (const r of [...walks, ...curbs]) expect(inWorld(r)).toBe(true)
  })

  it('keeps sidewalks off the road', () => {
    const { walks } = sidewalkRects()
    for (const r of walks) {
      const onNS = r.x1 > C - HALF_ROAD + 1e-9 && r.x0 < C + HALF_ROAD - 1e-9
      const onEW = r.y1 > C - HALF_ROAD + 1e-9 && r.y0 < C + HALF_ROAD - 1e-9
      expect(onNS || onEW).toBe(false)
    }
  })
})
