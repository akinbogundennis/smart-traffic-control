// Shared turn-curve geometry.
//
// The simulation turns a vehicle with an instant pivot at the corner where
// its entry lane meets its exit lane. The renderers draw that turn as a
// quadratic Bezier from R units before the corner to R units after it, with
// the corner as the control point (see components/intersection/turnPath.js).
//
// The simulation also needs the curve: a car following a turning vehicle must
// stay behind where that vehicle is drawn, not where the pivot model puts it,
// or the two overlap on screen while the turner sweeps out of the lane.

import { TURN } from './constants.js'

// Right turns hug the curb, so their curve is tighter than left turns.
export const TURN_RADIUS = Object.freeze({ [TURN.LEFT]: 40, [TURN.RIGHT]: 22 })

// Curve parameter for a signed distance d from the corner (-R..R).
export function curveT(d, R) {
  return Math.min(1, Math.max(0, (d + R) / (2 * R)))
}

// Where the drawn vehicle centre sits along the ENTRY lane, relative to the
// corner (negative = before it). It never passes the corner along the entry
// axis; the rest of the motion is sideways into the exit lane.
export function curveEntryOffset(d, R) {
  const t = curveT(d, R)
  return -R * (1 - t) * (1 - t)
}
