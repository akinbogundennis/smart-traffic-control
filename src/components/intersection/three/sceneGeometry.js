// Pure geometry for the 3D intersection.
//
// Converts the shared 700x700 simulation world into Three.js scene space and
// describes every static road element as plain data. Nothing here creates
// Three.js objects or touches React, so it can be tested without WebGL.
//
// Coordinates:
//   world  (x, y): the simulation's top-down frame, origin top-left, +y down.
//   scene  (x, y, z): Three.js, ground is x/z, +y is up. World y maps to +z.
//   One scene unit equals one world unit, centred on the intersection.

import {
  WORLD,
  C,
  LANE_W,
  ROAD_W,
  HALF_ROAD,
  STOP,
  STOP_LINE,
  HEADING,
  laneCenter,
} from '../../../utils/geometry.js'
import { LANES_PER_APPROACH } from '../../../utils/constants.js'

export const APPROACHES = ['north', 'south', 'east', 'west']

// Small fixed heights keep coplanar layers from z-fighting. They are visual
// only and never feed back into simulation positions.
export const ELEVATION = {
  ground: -0.6,
  asphalt: 0,
  marking: 0.12,
  arrow: 0.16,
  hotspot: 0.3,
  sidewalk: 1.6,
}

export const SIDEWALK_W = 24
export const CROSSWALK = { inner: STOP + 6, outer: STOP + 20 } // distance from centre
export const STOP_BAR = { inner: STOP_LINE - 5, outer: STOP_LINE - 1 }
export const ARROW_SETBACK = STOP + 55
const ARROW_SCALE = 1.25

// --------------------------------------------------------------------------
// Coordinate conversion
// --------------------------------------------------------------------------

export function worldToScene({ x, y }, elevation = 0) {
  return [x - C, elevation, y - C]
}

export function sceneToWorld([x, , z]) {
  return { x: x + C, y: z + C }
}

// Normalise an angle into (-PI, PI].
export function normalizeAngle(a) {
  let r = a % (Math.PI * 2)
  if (r <= -Math.PI) r += Math.PI * 2
  if (r > Math.PI) r -= Math.PI * 2
  return r + 0 // turns -0 into 0 so equal angles compare equal
}

// Yaw (rotation about scene +y) that turns a model authored with its front
// toward local -z so it faces along the world travel vector (x, y).
export function yawForTravelVector({ x, y }) {
  return normalizeAngle(Math.atan2(-x, -y))
}

// World travel vector for a yaw (inverse of yawForTravelVector).
export function travelVectorForYaw(yaw) {
  return { x: -Math.sin(yaw), y: -Math.cos(yaw) }
}

export function travelVector(dir) {
  return HEADING[dir]
}

// The driver's left in world space (+y down), for a forward vector.
export function driverLeft({ x, y }) {
  return { x: y, y: -x }
}

// --------------------------------------------------------------------------
// World edge band: where vehicles spawn and are removed
// --------------------------------------------------------------------------

// The simulation spawns and removes vehicles 30 units outside the world.
// Vehicles fade by position so they are already invisible there.
export const EDGE = { band: 30, fadeDistance: 15 }

export function outsideDistance({ x, y }) {
  return Math.max(0, -x, x - WORLD, -y, y - WORLD)
}

export function edgeOpacity(world) {
  const out = outsideDistance(world)
  return Math.min(1, Math.max(0, 1 - out / EDGE.fadeDistance))
}

// --------------------------------------------------------------------------
// Static road descriptors (all rectangles in WORLD coordinates)
// --------------------------------------------------------------------------

const rect = (x0, y0, x1, y1) => ({
  x0: Math.min(x0, x1),
  y0: Math.min(y0, y1),
  x1: Math.max(x0, x1),
  y1: Math.max(y0, y1),
})

// For a leg of the road (the part of an approach outside the box), return a
// rectangle given a cross-axis span and a distance span from the centre.
// `dir` names the approach whose leg it is.
function legRect(dir, crossA, crossB, distA, distB) {
  switch (dir) {
    case 'north':
      return rect(crossA, C - distA, crossB, C - distB)
    case 'south':
      return rect(crossA, C + distA, crossB, C + distB)
    case 'west':
      return rect(C - distA, crossA, C - distB, crossB)
    case 'east':
      return rect(C + distA, crossA, C + distB, crossB)
    default:
      throw new Error(`unknown approach ${dir}`)
  }
}

// The inbound half of a leg, as a cross-axis span.
export function inboundSpan(dir) {
  switch (dir) {
    case 'north':
      return [C - HALF_ROAD, C] // west half
    case 'south':
      return [C, C + HALF_ROAD] // east half
    case 'west':
      return [C, C + HALF_ROAD] // south half
    case 'east':
      return [C - HALF_ROAD, C] // north half
    default:
      throw new Error(`unknown approach ${dir}`)
  }
}

export function asphaltRects() {
  return [
    rect(C - HALF_ROAD, 0, C + HALF_ROAD, WORLD), // north-south road, through the box
    rect(0, C - HALF_ROAD, C - HALF_ROAD, C + HALF_ROAD), // west leg
    rect(C + HALF_ROAD, C - HALF_ROAD, WORLD, C + HALF_ROAD), // east leg
  ]
}

// Distance from the centre to the world edge along any leg.
const LEG_END = C

export function markingRects() {
  const white = []
  const yellow = []

  for (const dir of APPROACHES) {
    // Double yellow centre line, from the box edge to the world edge.
    yellow.push(legRect(dir, C - 2.25, C - 0.75, STOP, LEG_END))
    yellow.push(legRect(dir, C + 0.75, C + 2.25, STOP, LEG_END))

    // Solid white road-edge lines.
    white.push(legRect(dir, C - HALF_ROAD + 1.5, C - HALF_ROAD + 3, STOP + SIDEWALK_W, LEG_END))
    white.push(legRect(dir, C + HALF_ROAD - 3, C + HALF_ROAD - 1.5, STOP + SIDEWALK_W, LEG_END))

    // Dashed lane separators on both halves of the leg, stopping at the stop bar.
    for (let i = 1; i < LANES_PER_APPROACH; i++) {
      for (const cross of [C - LANE_W * i, C + LANE_W * i]) {
        for (let d = STOP_LINE + 6; d < LEG_END; d += 24) {
          white.push(legRect(dir, cross - 0.75, cross + 0.75, d, Math.min(d + 12, LEG_END)))
        }
      }
    }

    // Stop bar across the inbound half only, just ahead of where bumpers stop.
    const [a, b] = inboundSpan(dir)
    white.push(legRect(dir, a, b, STOP_BAR.inner, STOP_BAR.outer))

    // Zebra crosswalk across the full road width, between box and stop bar.
    const stripes = 12
    const pitch = ROAD_W / stripes
    for (let i = 0; i < stripes; i++) {
      const s0 = C - HALF_ROAD + i * pitch + 1.25
      white.push(legRect(dir, s0, s0 + pitch - 2.5, CROSSWALK.inner, CROSSWALK.outer))
    }
  }

  return { white, yellow }
}

// --------------------------------------------------------------------------
// Lane arrows: one straight-left in lane 0, one straight-right in lane 1
// --------------------------------------------------------------------------

// Local arrow outlines, authored pointing "forward" toward local -y with +x
// to the driver's right (the same convention as the 2D renderer).
const SHAFT = [
  [0, -12],
  [6, 0],
  [2, 0],
  [2, 12],
  [-2, 12],
  [-2, 0],
  [-6, 0],
]
const LEFT_BRANCH = [
  [-12, 0],
  [-6, -6],
  [-6, -2],
  [0, -2],
  [0, 2],
  [-6, 2],
  [-6, 6],
]

function arrowAnchor(dir, lane) {
  switch (dir) {
    case 'north':
      return { x: laneCenter('north', lane), y: C - ARROW_SETBACK }
    case 'south':
      return { x: laneCenter('south', lane), y: C + ARROW_SETBACK }
    case 'west':
      return { x: C - ARROW_SETBACK, y: laneCenter('west', lane) }
    case 'east':
      return { x: C + ARROW_SETBACK, y: laneCenter('east', lane) }
    default:
      throw new Error(`unknown approach ${dir}`)
  }
}

// Map a local arrow point into world space: local -y -> travel direction,
// local +x -> driver's right.
function localToWorld([lx, ly], anchor, dir) {
  const f = HEADING[dir]
  const left = driverLeft(f)
  const right = { x: -left.x, y: -left.y }
  const s = ARROW_SCALE
  return {
    x: anchor.x + (right.x * lx - f.x * ly) * s,
    y: anchor.y + (right.y * lx - f.y * ly) * s,
  }
}

export function arrowDescriptors() {
  const arrows = []
  for (const dir of APPROACHES) {
    for (let lane = 0; lane < LANES_PER_APPROACH; lane++) {
      const turn = lane === 0 ? 'left' : 'right'
      const anchor = arrowAnchor(dir, lane)
      const branchLocal = turn === 'left' ? LEFT_BRANCH : LEFT_BRANCH.map(([x, y]) => [-x, y])
      arrows.push({
        dir,
        lane,
        turn,
        anchor,
        shaft: SHAFT.map((p) => localToWorld(p, anchor, dir)),
        branch: branchLocal.map((p) => localToWorld(p, anchor, dir)),
        // The branch tip, used to check the turn side.
        tip: localToWorld(turn === 'left' ? [-12, 0] : [12, 0], anchor, dir),
      })
    }
  }
  return arrows
}

// --------------------------------------------------------------------------
// Sidewalks and curbs around the four corners
// --------------------------------------------------------------------------

export function sidewalkRects() {
  const walks = []
  const curbs = []
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const inner = HALF_ROAD
      const outer = HALF_ROAD + SIDEWALK_W
      const xa = C + sx * inner
      const xb = C + sx * outer
      const ya = C + sy * inner
      const yb = C + sy * outer
      const xEdge = sx < 0 ? 0 : WORLD
      const yEdge = sy < 0 ? 0 : WORLD
      walks.push(rect(xa, ya, xb, yb)) // corner square
      walks.push(rect(xa, yb, xb, yEdge)) // along the north-south road
      walks.push(rect(xb, ya, xEdge, yb)) // along the east-west road
      // Curbs on the road-facing edges.
      curbs.push(rect(xa, ya, xa + sx * 2, yEdge))
      curbs.push(rect(xa, ya, xEdge, ya + sy * 2))
    }
  }
  return { walks, curbs }
}

// Where context objects (trees, buildings) must never be placed.
export function keepOutZones() {
  const margin = HALF_ROAD + SIDEWALK_W + 6
  return {
    // Anything with |dx| or |dy| below this, measured from the centre, is road
    // or sidewalk.
    roadClearance: margin,
  }
}
