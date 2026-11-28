// Lane-disciplined turns.
//
// US rules used here:
//   - Left turns only from lane 0 (the lane nearest the centre line).
//   - Right turns only from lane 1 (the outer lane).
//   - Straight from either lane.
//   - No turn on red. A turning vehicle waits behind the stop line with everyone
//     else until its approach is green.
//   - An unprotected left turn yields to oncoming traffic. If both sides are
//     turning left, the one that reached the line first goes and the other waits.
//   - A right turn does not cross oncoming traffic, but it must not enter the
//     outbound lane until there is a gap.
//
// The turn itself is a 90 degree change of direction at the corner where the
// entry lane meets the target lane. Position is continuous: the corner is the
// same point in both coordinate systems.

import { LIGHT, TURN, VEHICLE, VEHICLE_STATUS } from "../utils/constants.js"
import {
  laneCenter,
  progress,
  gapToStopLine,
  clearedIntersection,
  pastStopLine,
} from "../utils/geometry.js"

const RIGHT = { north: "east", south: "west", west: "north", east: "south" }
const LEFT = { north: "west", south: "east", west: "south", east: "north" }
const ONCOMING = { north: "south", south: "north", west: "east", east: "west" }

const LEFT_YIELD_RANGE = 160
const AT_LINE = 3 // px: front bumper this close to the stop line counts as at the line
const CRITICAL_GAP_S = 4 // s: a left turner waits if oncoming traffic arrives sooner
const CROSSING_MARGIN = 10 // px: clearance past the crossing point before it is safe
const SNEAK_DEPTH = 15 // px past the stop line where a sneaking left turner waits

export function targetDirection(dir, turn) {
  if (turn === TURN.RIGHT) return RIGHT[dir]
  if (turn === TURN.LEFT) return LEFT[dir]
  return dir
}

export function turnPointAlong(v) {
  return laneCenter(targetDirection(v.dir, v.turn), v.lane)
}

export function distanceToTurnPoint(v) {
  return progress(v.dir, turnPointAlong(v)) - progress(v.dir, v.along)
}

function needsTurn(v) {
  return !v.emergency && !v.turned && v.turn && v.turn !== TURN.STRAIGHT
}

// An oncoming vehicle a left turner must yield to: one already in the
// intersection, one at the front of its lane at the stop line (about to go),
// or one moving that would reach the stop line within the critical gap.
// A vehicle stopped further back in a queue is not a hazard, and neither is
// one held by its own red light. Counting either deadlocked the intersection:
// a left turner caught in the box when the light changed waited forever for
// oncoming cars that were stopped at a red, and blocked the cross street.
function isImmediateHazard(turner, other, lights, vehicles) {
  // Once the oncoming vehicle's rear is past the turner's crossing point, it
  // can no longer meet the turner. Waiting for it to leave the whole box held
  // left turners through most of a green under steady oncoming traffic.
  const crossing = progress(other.dir, turnPointAlong(turner))
  if (progress(other.dir, other.along) - other.length / 2 > crossing + CROSSING_MARGIN) return false
  // An oncoming right turner leaves its lane before reaching the crossing
  // point and ends in the other outbound lane, so the paths never meet.
  if (other.turn === TURN.RIGHT && progress(other.dir, turnPointAlong(other)) < crossing - CROSSING_MARGIN) return false
  if (pastStopLine(other.dir, other.along)) return true
  // A committed turner (see commitLeftTurn) is already crossing. Oncoming
  // traffic behind its line yields to it, so it only waits for vehicles
  // already in the box. Re-yielding to new arrivals stopped it mid-box, where
  // it blocked its lane and the cross street.
  if (turner.leftCommitted) return false
  if (lights && lights[other.dir] === LIGHT.RED) return false
  const gap = gapToStopLine(other.dir, other.along, other.length)
  if (gap >= LEFT_YIELD_RANGE) return false
  // Only the first vehicle in its lane can reach the crossing next; the ones
  // queued behind it are judged once they move up.
  if (!isFrontOfLane(other, vehicles)) return false
  if (gap <= AT_LINE) return true
  return other.speed < 1 || gap / other.speed < CRITICAL_GAP_S
}

// End-of-green "sneaker": a left turner that waited at the front of its lane
// through the green, still blocked by oncoming traffic when the light turns
// yellow, may pull just past the stop line and finish the turn once oncoming
// traffic has stopped. This is legal and common in the US, and it guarantees
// at least one left turn per cycle. Without it, a long oncoming queue could
// hold the lane, and every car behind the turner, for many cycles.
export function canSneak(v, vehicles, lights) {
  return (
    !v.emergency &&
    v.turn === TURN.LEFT &&
    !v.turned &&
    !v.sneaking &&
    !!lights &&
    lights[v.dir] === LIGHT.YELLOW &&
    v.speed === 0 &&
    !pastStopLine(v.dir, v.along) &&
    gapToStopLine(v.dir, v.along, v.length) <= AT_LINE &&
    isFrontOfLane(v, vehicles)
  )
}

// A left turner that has passed its stop line with a clear gap is committed
// to the turn. Call after each move.
export function commitLeftTurn(v, vehicles, lights) {
  if (v.leftCommitted || v.turned || v.emergency || v.turn !== TURN.LEFT) return
  if (!pastStopLine(v.dir, v.along)) return
  if (turnAllowed(v, vehicles, lights)) v.leftCommitted = true
}

// Does `v`, still behind its stop line, have to yield to a committed oncoming
// left turner whose path it would cross? Right turners leave before the
// crossing point, so they never conflict.
export function yieldsToCommittedLeft(v, vehicles) {
  if (v.emergency || v.turned || v.turn === TURN.RIGHT) return false
  if (pastStopLine(v.dir, v.along)) return false
  return vehicles.some(
    (o) =>
      o.leftCommitted &&
      !o.turned &&
      o.dir === ONCOMING[v.dir] &&
      o.status !== VEHICLE_STATUS.EXITED,
  )
}

function isFrontOfLane(v, vehicles) {
  const p = progress(v.dir, v.along)
  return !vehicles.some(
    (o) =>
      o !== v &&
      o.dir === v.dir &&
      o.lane === v.lane &&
      !o.turned &&
      o.status !== VEHICLE_STATUS.EXITED &&
      !pastStopLine(o.dir, o.along) &&
      progress(o.dir, o.along) > p,
  )
}

// At an all-way stop, oncoming traffic only has priority if it is already
// moving through (past its stop line) or stopped at the line before us.
// Otherwise a left turner would wait behind every new oncoming arrival.
function blocksLeftTurnAllWay(turner, other) {
  if (pastStopLine(other.dir, other.along)) return true
  if (!other.stopDone) return false
  const mine = turner.stopArrival ?? Infinity
  const theirs = other.stopArrival ?? Infinity
  return theirs < mine || (theirs === mine && other.id < turner.id)
}

function blocksLeftTurn(turner, other, lights, allWayStop, vehicles) {
  if (other === turner || other.status === VEHICLE_STATUS.EXITED) return false
  if (other.dir !== ONCOMING[turner.dir]) return false
  if (clearedIntersection(other.dir, other.along)) return false
  if (other.turn === TURN.LEFT && other.turned) return false
  if (allWayStop) return blocksLeftTurnAllWay(turner, other)
  if (!isImmediateHazard(turner, other, lights, vehicles)) return false
  // An opposing left turn that has already left the oncoming lane is clear
  // (checked above). One that has not turned yet is still crossing, so it has
  // priority unless it arrived second (otherwise the two wait on each other).
  if (other.turn === TURN.LEFT) {
    const mine = turner.arrivalTime ?? Infinity
    const theirs = other.arrivalTime ?? Infinity
    if (mine < theirs || (mine === theirs && turner.id < other.id)) return false
  }
  return true
}

function outboundGapClear(v, vehicles) {
  const dest = targetDirection(v.dir, v.turn)
  const at = laneCenter(v.dir, v.lane)
  for (const o of vehicles) {
    if (o === v || o.status === VEHICLE_STATUS.EXITED) continue
    if (o.dir !== dest || o.lane !== v.lane) continue
    const gap =
      Math.abs(progress(dest, o.along) - progress(dest, at)) -
      o.length / 2 -
      v.length / 2
    if (gap < VEHICLE.minGap) return false
  }
  return true
}

// `lights` is the current light map. It tells the turner whether oncoming
// traffic is held by a red, and whether the signal has failed (all-way stop).
export function turnAllowed(v, vehicles, lights = null) {
  if (!needsTurn(v)) return false
  const allWayStop = !!lights && Object.values(lights).some((l) => l === LIGHT.FLASH_RED)
  if (v.turn === TURN.LEFT && vehicles.some((o) => blocksLeftTurn(v, o, lights, allWayStop, vehicles))) return false
  return outboundGapClear(v, vehicles)
}

export function turnHoldDistance(v, vehicles, lights = null) {
  if (!needsTurn(v)) return null
  const toCorner = distanceToTurnPoint(v)
  if (v.turn === TURN.LEFT && !turnAllowed(v, vehicles, lights)) {
    // A "sneaker" (see canSneak) waits just past the stop line; everyone
    // else waits at it.
    return gapToStopLine(v.dir, v.along, v.length) + (v.sneaking ? SNEAK_DEPTH : 0)
  }
  return toCorner
}

export function applyTurn(v) {
  if (!needsTurn(v)) return false
  const newDir = targetDirection(v.dir, v.turn)
  const newAlong = laneCenter(v.dir, v.lane)
  v.dir = newDir
  v.along = newAlong
  v.turned = true
  return true
}
