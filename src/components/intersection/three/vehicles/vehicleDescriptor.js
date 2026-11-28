// Snapshot vehicle -> plain render descriptor, and per-type part layouts.
//
// The adapter only copies values out of the snapshot. It uses the shared
// `toXY` so 3D vehicles sit exactly where the simulation puts them, including
// after turns (a turn changes `dir`, and `toXY` follows it).

import { HEADING } from '../../../../utils/geometry.js'
import { VEHICLE_TYPE } from '../../../../utils/constants.js'
import { yawForTravelVector } from '../sceneGeometry.js'
import { renderPose } from '../../turnPath.js'

const TYPES = new Set([VEHICLE_TYPE.CAR, VEHICLE_TYPE.TRUCK, VEHICLE_TYPE.BUS, VEHICLE_TYPE.EMERGENCY])

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v)

// Returns a descriptor, or null if the vehicle cannot be placed safely.
export function vehicleDescriptor(v) {
  if (!v || !HEADING[v.dir]) return null
  if (![v.along, v.lane, v.length, v.width].every(isFiniteNumber)) return null
  if (v.length <= 0 || v.width <= 0) return null

  // Straight-line position, or a point on the smoothed curve near a turn.
  const { x, y, heading } = renderPose(v)
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return null

  let type = v.emergency ? VEHICLE_TYPE.EMERGENCY : v.type
  if (!TYPES.has(type)) type = VEHICLE_TYPE.CAR

  return {
    id: v.id,
    type,
    emergency: !!v.emergency,
    color: typeof v.color === 'string' ? v.color : '#d7dde4',
    length: v.length,
    width: v.width,
    dir: v.dir,
    lane: v.lane,
    turn: v.turn,
    turned: !!v.turned,
    speed: isFiniteNumber(v.speed) ? v.speed : 0,
    x,
    y,
    yaw: yawForTravelVector(heading),
  }
}

export function projectVehicles(vehicles, warn = () => {}) {
  const out = []
  for (const v of vehicles ?? []) {
    const d = vehicleDescriptor(v)
    if (d) out.push(d)
    else warn(v)
  }
  return out
}

// --------------------------------------------------------------------------
// Part layouts. Each part is a box or cylinder in vehicle-local space, front
// toward -z, ground at y = 0. Sizes derive from the snapshot dimensions.
// --------------------------------------------------------------------------

function wheels(W, L, r, zs) {
  const parts = []
  for (const z of zs) {
    for (const side of [-1, 1]) {
      parts.push({
        name: 'wheel',
        shape: 'cylinder',
        material: 'tire',
        size: [r, W * 0.14, r], // radius, width, radius
        position: [side * (W / 2 - W * 0.05), r, z],
        rotation: [0, 0, Math.PI / 2],
      })
    }
  }
  return parts
}

function lamps(W, L, y, h) {
  return [
    { name: 'headlight', shape: 'box', material: 'headlight', size: [W * 0.22, h, 0.8], position: [-W * 0.3, y, -L / 2 - 0.2] },
    { name: 'headlight', shape: 'box', material: 'headlight', size: [W * 0.22, h, 0.8], position: [W * 0.3, y, -L / 2 - 0.2] },
    { name: 'taillight', shape: 'box', material: 'taillight', size: [W * 0.22, h, 0.8], position: [-W * 0.3, y, L / 2 + 0.2] },
    { name: 'taillight', shape: 'box', material: 'taillight', size: [W * 0.22, h, 0.8], position: [W * 0.3, y, L / 2 + 0.2] },
  ]
}

function carParts(W, L) {
  const r = W * 0.19
  const bodyH = W * 0.38
  const cabH = W * 0.34
  const bodyY = r * 0.9 + bodyH / 2
  return [
    { name: 'body', shape: 'box', material: 'body', size: [W, bodyH, L], position: [0, bodyY, 0] },
    { name: 'cabin', shape: 'box', material: 'glass', size: [W * 0.84, cabH, L * 0.5], position: [0, bodyY + bodyH / 2 + cabH / 2, L * 0.04] },
    { name: 'roof', shape: 'box', material: 'body', size: [W * 0.78, W * 0.06, L * 0.4], position: [0, bodyY + bodyH / 2 + cabH + W * 0.03, L * 0.06] },
    ...wheels(W, L, r, [-L * 0.32, L * 0.32]),
    ...lamps(W, L, bodyY, bodyH * 0.35),
  ]
}

function truckParts(W, L) {
  const r = W * 0.21
  const cabL = L * 0.3
  const cargoL = L * 0.64
  const cabH = W * 0.95
  const cargoH = W * 1.15
  const base = r * 0.9
  return [
    { name: 'cab', shape: 'box', material: 'body', size: [W, cabH, cabL], position: [0, base + cabH / 2, -L / 2 + cabL / 2] },
    { name: 'windshield', shape: 'box', material: 'glass', size: [W * 0.9, cabH * 0.35, 0.6], position: [0, base + cabH * 0.72, -L / 2 - 0.1] },
    { name: 'cargo', shape: 'box', material: 'cargo', size: [W * 1.02, cargoH, cargoL], position: [0, base + cargoH / 2, L / 2 - cargoL / 2] },
    ...wheels(W, L, r, [-L * 0.36, L * 0.18, L * 0.38]),
    ...lamps(W, L, base + W * 0.25, W * 0.12),
  ]
}

function busParts(W, L) {
  const r = W * 0.2
  const bodyH = W * 1.12
  const base = r * 0.9
  const parts = [
    { name: 'body', shape: 'box', material: 'body', size: [W, bodyH, L], position: [0, base + bodyH / 2, 0] },
    { name: 'windowBand', shape: 'box', material: 'glass', size: [W + 0.4, bodyH * 0.3, L * 0.86], position: [0, base + bodyH * 0.66, L * 0.02] },
    { name: 'windshield', shape: 'box', material: 'glass', size: [W * 0.9, bodyH * 0.38, 0.6], position: [0, base + bodyH * 0.66, -L / 2 - 0.1] },
    ...wheels(W, L, r, [-L * 0.34, L * 0.3]),
    ...lamps(W, L, base + W * 0.2, W * 0.12),
  ]
  // Repeated pillars split the window band into separate side windows.
  const pillars = 6
  for (let i = 0; i <= pillars; i++) {
    const z = -L * 0.41 + (i * L * 0.84) / pillars
    parts.push({ name: 'pillar', shape: 'box', material: 'body', size: [W + 0.8, bodyH * 0.3, 1.2], position: [0, base + bodyH * 0.66, z] })
  }
  return parts
}

function emergencyParts(W, L) {
  const r = W * 0.19
  const bodyH = W * 0.85
  const base = r * 0.9
  const roofY = base + bodyH
  return [
    { name: 'body', shape: 'box', material: 'body', size: [W, bodyH, L], position: [0, base + bodyH / 2, 0] },
    { name: 'stripe', shape: 'box', material: 'stripe', size: [W + 0.3, bodyH * 0.14, L * 0.98], position: [0, base + bodyH * 0.45, 0] },
    { name: 'windshield', shape: 'box', material: 'glass', size: [W * 0.88, bodyH * 0.32, 0.6], position: [0, base + bodyH * 0.72, -L / 2 - 0.1] },
    { name: 'lightbar', shape: 'box', material: 'flashRed', size: [W * 0.4, W * 0.14, W * 0.24], position: [-W * 0.22, roofY + W * 0.07, -L * 0.3] },
    { name: 'lightbar', shape: 'box', material: 'flashBlue', size: [W * 0.4, W * 0.14, W * 0.24], position: [W * 0.22, roofY + W * 0.07, -L * 0.3] },
    { name: 'cross', shape: 'box', material: 'stripe', size: [W * 0.16, 0.3, W * 0.5], position: [0, roofY + 0.15, L * 0.12] },
    { name: 'cross', shape: 'box', material: 'stripe', size: [W * 0.5, 0.3, W * 0.16], position: [0, roofY + 0.15, L * 0.12] },
    ...wheels(W, L, r, [-L * 0.32, L * 0.32]),
    ...lamps(W, L, base + bodyH * 0.25, W * 0.1),
  ]
}

export function vehicleParts(descriptor) {
  const W = descriptor.width
  const L = descriptor.length
  switch (descriptor.type) {
    case VEHICLE_TYPE.TRUCK:
      return truckParts(W, L)
    case VEHICLE_TYPE.BUS:
      return busParts(W, L)
    case VEHICLE_TYPE.EMERGENCY:
      return emergencyParts(W, L)
    default:
      return carParts(W, L)
  }
}
