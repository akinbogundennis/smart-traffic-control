// Pure descriptors for pole-mounted signal assemblies.
//
// Each approach gets one far-side assembly, as is common in the US: a pole on
// the far corner to the driver's right, and a mast arm reaching over the
// inbound lanes with one three-lens head centred over each lane. Every head
// on an approach shows exactly that approach's light from the snapshot. When
// the signal has failed, every head flashes its red lens.
// There is no per-lane state, no turn-arrow head, and no timing here.

import { C, HALF_ROAD, laneCenter } from '../../../../utils/geometry.js'
import { LANES_PER_APPROACH, LIGHT } from '../../../../utils/constants.js'
import { APPROACHES, driverLeft, travelVector, yawForTravelVector } from '../sceneGeometry.js'

export const SIGNAL = Object.freeze({
  setback: HALF_ROAD + 12, // along travel and sideways from the centre
  poleHeight: 58,
  armHeight: 54,
  headCenterHeight: 42,
  head: Object.freeze({ width: 9, height: 26, depth: 7 }),
  lensRadius: 3.1,
  lensSpacing: 8,
})

export const LENS_ORDER = [LIGHT.RED, LIGHT.YELLOW, LIGHT.GREEN]
const VALID = new Set([...LENS_ORDER, LIGHT.FLASH_RED])

function polePosition(dir) {
  const f = travelVector(dir)
  const left = driverLeft(f)
  const s = SIGNAL.setback
  // Far side (beyond the box along travel), on the driver's right.
  return { x: C + f.x * s - left.x * s, y: C + f.y * s - left.y * s }
}

export function signalPolePositions() {
  return APPROACHES.map((dir) => ({ dir, ...polePosition(dir) }))
}

// Resolve an approach's light, failing closed to red for unknown values.
export function resolveLight(value, warn = () => {}) {
  if (VALID.has(value)) return value
  warn(value)
  return LIGHT.RED
}

// `flashOn` is the current half of the flash cycle, used only when a light is
// flashing red (signal failure).
export function signalDescriptors(lights = {}, warn = () => {}, flashOn = true) {
  return APPROACHES.map((dir) => {
    const f = travelVector(dir)
    const state = resolveLight(lights[dir], (v) => warn(dir, v))
    const pole = polePosition(dir)
    const vertical = dir === 'north' || dir === 'south'
    const heads = []
    for (let lane = 0; lane < LANES_PER_APPROACH; lane++) {
      const cross = laneCenter(dir, lane)
      heads.push({
        lane,
        x: vertical ? cross : pole.x,
        y: vertical ? pole.y : cross,
        lenses: LENS_ORDER.map((color) => ({
          color,
          on: state === LIGHT.FLASH_RED ? color === LIGHT.RED && flashOn : color === state,
        })),
      })
    }
    // The arm runs from the pole to just past the lane nearest the centre.
    const reach = laneCenter(dir, 0) + (vertical ? Math.sign(C - pole.x) : Math.sign(C - pole.y)) * 10
    const armEnd = vertical ? { x: reach, y: pole.y } : { x: pole.x, y: reach }
    return {
      dir,
      state,
      pole,
      armEnd,
      // Heads face the drivers approaching them (opposite to travel).
      faceYaw: yawForTravelVector({ x: -f.x, y: -f.y }),
      heads,
    }
  })
}
