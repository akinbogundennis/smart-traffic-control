// Feature: realistic-intersection-visualization, Property 6: Vehicle Projection Preserves Snapshot Identity and Shape
// Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.6, 6.7

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import { HEADING, toXY } from '../../../../utils/geometry.js'
import { VEHICLE, VEHICLE_TYPE } from '../../../../utils/constants.js'
import { projectVehicles, vehicleDescriptor, vehicleParts } from '../vehicles/vehicleDescriptor.js'
import { travelVectorForYaw } from '../sceneGeometry.js'

const DIRS = ['north', 'south', 'east', 'west']
const TYPES = [VEHICLE_TYPE.CAR, VEHICLE_TYPE.TRUCK, VEHICLE_TYPE.BUS, VEHICLE_TYPE.EMERGENCY]
const SIZE = {
  car: [VEHICLE.length, VEHICLE.width],
  truck: [VEHICLE.length * 1.6, VEHICLE.width * 1.1],
  bus: [VEHICLE.length * 1.9, VEHICLE.width * 1.15],
  emergency: [VEHICLE.length * 1.15, VEHICLE.width * 1.05],
}

function deepFreeze(o) {
  Object.values(o).forEach((v) => v && typeof v === 'object' && deepFreeze(v))
  return Object.freeze(o)
}

function randomVehicle(rng, i) {
  const type = TYPES[rng.int(0, 3)]
  const [length, width] = SIZE[type]
  return deepFreeze({
    id: i,
    dir: DIRS[rng.int(0, 3)],
    lane: type === 'emergency' ? 0.5 : rng.int(0, 1),
    along: rng.float(-30, 730),
    type,
    emergency: type === 'emergency',
    turn: 'straight',
    turned: rng.chance(0.2),
    color: '#5bb8ff',
    length,
    width,
    status: 'moving',
    speed: rng.float(0, 90),
  })
}

const bbox = (parts) => {
  let maxY = 0
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of parts) {
    const half = p.shape === 'cylinder' ? p.size[0] : p.size[2] / 2
    maxY = Math.max(maxY, p.position[1] + (p.shape === 'cylinder' ? p.size[0] : p.size[1] / 2))
    minZ = Math.min(minZ, p.position[2] - half)
    maxZ = Math.max(maxZ, p.position[2] + half)
  }
  return { height: maxY, length: maxZ - minZ }
}

describe('Property 6: Vehicle Projection Preserves Snapshot Identity and Shape', () => {
  it('preserves identity, colour, size, lane position and heading for 300 vehicles', () => {
    const rng = createRng('p6-vehicles')
    for (let i = 0; i < 300; i++) {
      const v = randomVehicle(rng, i)
      const d = vehicleDescriptor(v) // frozen input must not be written to
      expect(d.id).toBe(v.id)
      expect(d.color).toBe(v.color)
      expect(d.length).toBe(v.length)
      expect(d.width).toBe(v.width)
      expect(d.lane).toBe(v.lane)
      expect(d.dir).toBe(v.dir)
      expect(d.type).toBe(v.type)
      const { x, y } = toXY(v.dir, v.along, v.lane)
      expect(d.x).toBe(x)
      expect(d.y).toBe(y)
      const f = travelVectorForYaw(d.yaw)
      expect(f.x).toBeCloseTo(HEADING[v.dir].x, 9)
      expect(f.y).toBeCloseTo(HEADING[v.dir].y, 9)

      for (const p of vehicleParts(d)) {
        for (const s of p.size) expect(s).toBeGreaterThan(0)
        for (const c of p.position) expect(Number.isFinite(c)).toBe(true)
      }
    }
  })

  it('builds distinguishable assemblies for each type', () => {
    const names = (type) => {
      const [length, width] = SIZE[type]
      return new Set(vehicleParts({ type, length, width }).map((p) => p.name))
    }
    expect([...names('car')]).toEqual(expect.arrayContaining(['body', 'cabin', 'headlight', 'taillight', 'wheel']))
    expect([...names('truck')]).toEqual(expect.arrayContaining(['cab', 'cargo', 'wheel']))
    expect([...names('bus')]).toEqual(expect.arrayContaining(['body', 'windowBand', 'pillar']))
    expect([...names('emergency')]).toEqual(expect.arrayContaining(['lightbar', 'cross', 'stripe']))

    const pillars = vehicleParts({ type: 'bus', length: SIZE.bus[0], width: SIZE.bus[1] }).filter((p) => p.name === 'pillar')
    expect(pillars.length).toBeGreaterThanOrEqual(4)

    // A bus is longer than a car, and its parts stay inside its footprint.
    const car = bbox(vehicleParts({ type: 'car', length: SIZE.car[0], width: SIZE.car[1] }))
    const bus = bbox(vehicleParts({ type: 'bus', length: SIZE.bus[0], width: SIZE.bus[1] }))
    expect(bus.length).toBeGreaterThan(car.length)
    expect(bus.height).toBeGreaterThan(car.height)
    for (const type of TYPES) {
      const [length, width] = SIZE[type]
      const b = bbox(vehicleParts({ type, length, width }))
      expect(b.length).toBeLessThanOrEqual(length + 2)
      expect(b.height).toBeLessThan(width * 2)
    }
  })

  it('treats any emergency-flagged vehicle as an emergency model', () => {
    const d = vehicleDescriptor({ id: 1, dir: 'east', lane: 0.5, along: 400, type: 'car', emergency: true, length: 25, width: 12.6 })
    expect(d.type).toBe('emergency')
  })

  it('falls back to a car for unknown types and skips malformed vehicles', () => {
    const base = { id: 1, dir: 'north', lane: 0, along: 100, type: 'hovercraft', length: 22, width: 12, color: '#fff' }
    expect(vehicleDescriptor(base).type).toBe('car')
    const warned = []
    const out = projectVehicles(
      [base, { ...base, id: 2, along: NaN }, { ...base, id: 3, dir: 'up' }, { ...base, id: 4, width: 0 }, null],
      (v) => warned.push(v?.id),
    )
    expect(out.map((d) => d.id)).toEqual([1])
    expect(warned).toEqual([2, 3, 4, undefined])
  })
})
