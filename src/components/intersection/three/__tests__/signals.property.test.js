// Feature: realistic-intersection-visualization, Property 7: Signal Assemblies Exactly Project Approach State
// Validates: Requirements 5.1, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9

import { describe, expect, it } from 'vitest'
import { C, HALF_ROAD, HEADING, laneCenter } from '../../../../utils/geometry.js'
import { LIGHT } from '../../../../utils/constants.js'
import { LENS_ORDER, signalDescriptors } from '../signals/signalDescriptors.js'
import { travelVectorForYaw, driverLeft } from '../sceneGeometry.js'

const DIRS = ['north', 'south', 'east', 'west']
const VALUES = [LIGHT.RED, LIGHT.YELLOW, LIGHT.GREEN]

// Every combination of the four approach lights: 3^4 = 81 maps.
function allLightMaps() {
  const maps = []
  for (let i = 0; i < 81; i++) {
    let n = i
    const m = {}
    for (const d of DIRS) {
      m[d] = VALUES[n % 3]
      n = Math.floor(n / 3)
    }
    maps.push(m)
  }
  return maps
}

describe('Property 7: Signal Assemblies Exactly Project Approach State', () => {
  it('lights exactly the snapshot lens on every head, for all 81 light maps', () => {
    for (const lights of allLightMaps()) {
      const assemblies = signalDescriptors(Object.freeze({ ...lights }))
      expect(assemblies.map((a) => a.dir).sort()).toEqual([...DIRS].sort())
      for (const a of assemblies) {
        expect(a.heads).toHaveLength(2)
        for (const head of a.heads) {
          expect(head.lenses.map((l) => l.color)).toEqual(LENS_ORDER) // red, yellow, green top to bottom
          const lit = head.lenses.filter((l) => l.on)
          expect(lit).toHaveLength(1)
          expect(lit[0].color).toBe(lights[a.dir])
        }
      }
    }
  })

  it('shows all red during all-red clearance', () => {
    const all = signalDescriptors({ north: 'red', south: 'red', east: 'red', west: 'red' })
    for (const a of all) for (const h of a.heads) expect(h.lenses.find((l) => l.on).color).toBe('red')
  })

  it('changing one approach does not change any other', () => {
    const base = { north: 'green', south: 'green', east: 'red', west: 'red' }
    const before = signalDescriptors(base)
    for (const d of DIRS) {
      for (const v of VALUES) {
        const after = signalDescriptors({ ...base, [d]: v })
        for (const other of DIRS.filter((o) => o !== d)) {
          expect(after.find((a) => a.dir === other)).toEqual(before.find((a) => a.dir === other))
        }
      }
    }
  })

  it.each(DIRS)('mounts the %s heads over its inbound lanes on the far side, facing the drivers', (dir) => {
    const a = signalDescriptors({ [dir]: 'green' }).find((s) => s.dir === dir)
    const f = HEADING[dir]
    const vertical = dir === 'north' || dir === 'south'

    // Far side: beyond the intersection box, along the direction of travel.
    const along = (p) => (p.x - C) * f.x + (p.y - C) * f.y
    expect(along(a.pole)).toBeGreaterThan(HALF_ROAD)
    // Pole is on the driver's right and off the road.
    const left = driverLeft(f)
    const side = (a.pole.x - C) * left.x + (a.pole.y - C) * left.y
    expect(side).toBeLessThan(-HALF_ROAD)

    for (const h of a.heads) {
      expect(vertical ? h.x : h.y).toBe(laneCenter(dir, h.lane))
      expect(along(h)).toBeGreaterThan(HALF_ROAD)
    }
    // Lenses face back toward approaching traffic.
    const face = travelVectorForYaw(a.faceYaw)
    expect(face.x).toBeCloseTo(-f.x, 9)
    expect(face.y).toBeCloseTo(-f.y, 9)
  })

  it('flashes only the red lens on every head during signal failure', () => {
    const failed = { north: 'flashRed', south: 'flashRed', east: 'flashRed', west: 'flashRed' }
    const warned = []
    for (const on of [true, false]) {
      for (const a of signalDescriptors(failed, (d) => warned.push(d), on)) {
        expect(a.state).toBe('flashRed')
        for (const h of a.heads) {
          const lit = h.lenses.filter((l) => l.on).map((l) => l.color)
          expect(lit).toEqual(on ? ['red'] : [])
        }
      }
    }
    expect(warned).toEqual([]) // flashing red is a valid state, not an error
  })

  it('fails closed to red for an unknown light value', () => {
    const warned = []
    const a = signalDescriptors({ north: 'purple', south: undefined }, (d, v) => warned.push([d, v]))
    for (const dir of ['north', 'south']) {
      const s = a.find((x) => x.dir === dir)
      expect(s.state).toBe('red')
      for (const h of s.heads) expect(h.lenses.find((l) => l.on).color).toBe('red')
    }
    expect(warned.map(([d]) => d)).toEqual(expect.arrayContaining(['north', 'south']))
  })
})
