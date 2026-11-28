// Deterministic low-detail surroundings.
//
// Places trees, shrubs, benches and simple buildings in the four corner
// parcels from a fixed seed, so the scene looks the same on every load.
// Placement rejects anything on the roads, sidewalks, crosswalks or hotspot
// zones, near signal poles, or tall enough near the roads to hide traffic
// from the fixed camera.

import { C, HALF_ROAD } from '../../../utils/geometry.js'
import { createRng } from '../../../utils/rng.js'
import { QUALITY } from './quality.js'
import { SIDEWALK_W } from './sceneGeometry.js'
import { signalPolePositions } from './signals/signalDescriptors.js'

export const ENVIRONMENT_SEED = 'intersection-context-v1'

// Distance from the road centrelines (in world units) that each kind keeps.
// Buildings keep well back so they never block the intersection view.
const MIN_AXIS_DISTANCE = {
  tree: HALF_ROAD + SIDEWALK_W + 26,
  shrub: HALF_ROAD + SIDEWALK_W + 10,
  bench: HALF_ROAD + SIDEWALK_W + 8,
  building: 190,
}
const POLE_CLEARANCE = 22
const PARCEL_EXTENT = C + 60 // context may run a little past the world edge

const BUILDING_COLORS = ['#7d8794', '#8f8577', '#6f7f86', '#9a8f84', '#76808b', '#857a6e']
const CROWN_COLORS = ['#2f6b3a', '#3a7d44', '#2c5f33', '#46874c']

function kindsForTier(tierKey) {
  const t = QUALITY[tierKey] ?? QUALITY.low
  return [
    { kind: 'building', count: t.buildings },
    { kind: 'tree', count: t.trees },
    { kind: 'shrub', count: t.shrubs },
    { kind: 'bench', count: Math.max(2, Math.round(t.shrubs / 4)) },
  ]
}

function radiusFor(kind, rng) {
  switch (kind) {
    case 'building':
      return rng.float(26, 40)
    case 'tree':
      return rng.float(9, 13)
    case 'shrub':
      return rng.float(4, 6.5)
    default:
      return 6
  }
}

function clearOfTraffic(kind, x, y, r) {
  const dx = Math.abs(x - C)
  const dy = Math.abs(y - C)
  const min = MIN_AXIS_DISTANCE[kind]
  return dx - r >= min && dy - r >= min
}

function clearOfPoles(x, y, r) {
  return signalPolePositions().every((p) => Math.hypot(p.x - x, p.y - y) >= r + POLE_CLEARANCE)
}

// Returns plain descriptors. Same seed and tier always give the same result.
export function generateEnvironment(tierKey = 'high', seed = ENVIRONMENT_SEED) {
  const rng = createRng(`${seed}:${tierKey}`)
  const placed = []

  for (const { kind, count } of kindsForTier(tierKey)) {
    let made = 0
    for (let attempt = 0; attempt < count * 60 && made < count; attempt++) {
      const sx = rng.chance(0.5) ? -1 : 1
      const sy = rng.chance(0.5) ? -1 : 1
      const r = radiusFor(kind, rng)
      const x = C + sx * rng.float(MIN_AXIS_DISTANCE[kind] + r, PARCEL_EXTENT)
      const y = C + sy * rng.float(MIN_AXIS_DISTANCE[kind] + r, PARCEL_EXTENT)
      if (!clearOfTraffic(kind, x, y, r) || !clearOfPoles(x, y, r)) continue
      if (placed.some((o) => Math.hypot(o.x - x, o.y - y) < o.radius + r + 4)) continue

      const item = { kind, x, y, radius: r }
      if (kind === 'building') {
        item.width = r * 1.4
        item.depth = r * 1.4
        item.height = rng.float(28, 60)
        item.color = BUILDING_COLORS[rng.int(0, BUILDING_COLORS.length - 1)]
      } else if (kind === 'tree') {
        item.height = rng.float(26, 38)
        item.color = CROWN_COLORS[rng.int(0, CROWN_COLORS.length - 1)]
      } else if (kind === 'shrub') {
        item.height = r * 1.2
        item.color = CROWN_COLORS[rng.int(0, CROWN_COLORS.length - 1)]
      } else {
        item.height = 4
        item.yaw = sx === sy ? 0 : Math.PI / 2
        item.color = '#6b4f37'
      }
      placed.push(item)
      made++
    }
  }
  return placed
}
