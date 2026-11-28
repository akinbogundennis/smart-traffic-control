// Smooth turn paths for rendering.
//
// The simulation turns a vehicle on an L: straight to a corner point, a
// 90 degree pivot, then straight out (see simulation/turns.js). Drawn as-is,
// cars snap around the corner. Near the corner, this helper places the
// vehicle on a smooth curve instead: a quadratic Bezier from R units before
// the corner to R units after it, with the corner as the control point.
//
// Purely visual. It reads the vehicle's simulated state and never changes it.
// The curve matches the straight path's position and heading at both ends,
// so it joins without a jump. Cars also move a little slower through the
// middle of the curve, as real turning traffic does.

import { HEADING, laneCenter, progress, toXY } from '../../utils/geometry.js'
import { TURN } from '../../utils/constants.js'
import { distanceToTurnPoint, targetDirection } from '../../simulation/turns.js'

// How far before and after the corner the curve starts and ends (world units).
// Right turns hug the curb, so their curve is tighter.
export const TURN_RADIUS = Object.freeze({ [TURN.LEFT]: 40, [TURN.RIGHT]: 22 })

const DIRS = ['north', 'south', 'east', 'west']

// The approach a turned vehicle came from.
export function entryDirection(dir, turn) {
  return DIRS.find((d) => targetDirection(d, turn) === dir) ?? null
}

// Where the entry lane meets the exit lane, in world coordinates.
export function turnCorner(entryDir, lane, turn) {
  const exitDir = targetDirection(entryDir, turn)
  const entryCross = laneCenter(entryDir, lane)
  const exitCross = laneCenter(exitDir, lane)
  return entryDir === 'north' || entryDir === 'south'
    ? { x: entryCross, y: exitCross }
    : { x: exitCross, y: entryCross }
}

// Signed distance from the corner along the vehicle's path: negative before
// the turn, positive after it. Null for vehicles that do not turn.
export function distanceFromCorner(v) {
  if (v.emergency || !v.turn || v.turn === TURN.STRAIGHT) return null
  if (!v.turned) return { entryDir: v.dir, d: -distanceToTurnPoint(v) }
  const entryDir = entryDirection(v.dir, v.turn)
  if (!entryDir) return null
  const cornerAlong = laneCenter(entryDir, v.lane)
  return { entryDir, d: progress(v.dir, v.along) - progress(v.dir, cornerAlong) }
}

// World position and unit travel heading for drawing a vehicle.
export function renderPose(v) {
  const straight = { ...toXY(v.dir, v.along, v.lane), heading: HEADING[v.dir] }
  const R = TURN_RADIUS[v.turn]
  const where = R ? distanceFromCorner(v) : null
  if (!where || where.d < -R || where.d > R) return straight

  const { entryDir, d } = where
  const f1 = HEADING[entryDir]
  const f2 = HEADING[targetDirection(entryDir, v.turn)]
  const c = turnCorner(entryDir, v.lane, v.turn)
  const a = { x: c.x - f1.x * R, y: c.y - f1.y * R }
  const b = { x: c.x + f2.x * R, y: c.y + f2.y * R }

  const t = (d + R) / (2 * R)
  const k0 = (1 - t) * (1 - t)
  const k1 = 2 * (1 - t) * t
  const k2 = t * t
  // Tangent of the curve: (1 - t) * f1 + t * f2, normalised.
  const hx = (1 - t) * f1.x + t * f2.x
  const hy = (1 - t) * f1.y + t * f2.y
  const n = Math.hypot(hx, hy)
  return {
    x: k0 * a.x + k1 * c.x + k2 * b.x,
    y: k0 * a.y + k1 * c.y + k2 * b.y,
    heading: { x: hx / n, y: hy / n },
  }
}

// Canvas rotation for 2D sprites authored pointing up (toward -y).
export function canvasAngle({ x, y }) {
  return Math.atan2(x, -y)
}
