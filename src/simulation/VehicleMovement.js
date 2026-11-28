// Vehicle movement engine.
//
// Advances every vehicle each simulation step with simple, deterministic
// longitudinal dynamics (no lane changes; one lane per vehicle for its life):
//
//  - Free flow:   accelerate toward the weather-adjusted target speed.
//  - Car-following: never close the gap to the vehicle ahead below minGap;
//                   brake early enough to stop within the available gap.
//  - Signal:      a regular vehicle that has not yet passed the stop line must
//                 stop there unless its light is green. Once past the stop line
//                 it is committed and clears the intersection.
//  - Emergency:   emergency vehicles do not stop for signals. They ride the
//                 lane line between the two lanes (lane 0.5), so they pass
//                 queued traffic. They still stop for the box access plan.
//  - Signal failure: with every light flashing red, each vehicle stops at the
//                 line for a moment (an all-way stop), then IntersectionManager
//                 lets vehicles go in the order they stopped.
//  - Access plan: IntersectionManager may hold a vehicle out of the box (a
//                 conflicting vehicle is crossing, or another vehicle has the
//                 right of way) or tell it to creep so an emergency vehicle can
//                 pass.
//  - Status:      APPROACHING -> QUEUED (stopped) -> MOVING -> CROSSING (past
//                 the stop line) -> EXITED (off the far side).
//
// Hotspot bookkeeping: while a vehicle is stopped inside the hotspot zone its
// `dwell` grows; it resets as soon as the vehicle moves. The virtual sensors
// read `dwell`, and the adaptive controller uses it to release a green early.
//
// Waiting time accrues whenever a vehicle is stopped before the stop line.
// Collisions only need checking within the same (dir, lane); crossings between
// roads are handled by IntersectionManager.

import {
  LIGHT,
  VEHICLE,
  VEHICLE_STATUS,
  WEATHER,
  INTERSECTION,
  ALL_WAY_STOP,
  TURN,
} from '../utils/constants.js'
import {
  stopLineAlong,
  pastStopLine,
  clearedIntersection,
  offWorld,
  progress,
  gapToStopLine,
  gapToBox,
  inHotspot,
  laneCenter,
} from '../utils/geometry.js'
import { TURN_RADIUS, curveEntryOffset } from '../utils/turnCurve.js'
import { planIntersectionAccess } from './IntersectionManager.js'
import {
  turnHoldDistance,
  distanceToTurnPoint,
  turnAllowed,
  applyTurn,
  targetDirection,
  canSneak,
  commitLeftTurn,
  yieldsToCommittedLeft,
} from './turns.js'

// For every vehicle within TURN_RADIUS of its turn corner, the space it still
// occupies in its ENTRY lane, keyed by `${entryDir}:${lane}`. Positions are in
// entry-lane progress units: `rear` is the back of the vehicle as drawn on its
// curve, and `sourceProgress` is where it would be if it had gone straight,
// so only vehicles behind it are constrained.
function turningLaneBlocks(vehicles) {
  const blocks = new Map()
  for (const v of vehicles) {
    if (v.emergency || v.status === VEHICLE_STATUS.EXITED || !v.turn || v.turn === TURN.STRAIGHT) continue
    const R = TURN_RADIUS[v.turn]
    let entryDir
    let d
    if (v.turned) {
      entryDir = DIRS.find((x) => targetDirection(x, v.turn) === v.dir)
      if (!entryDir) continue
      d = progress(v.dir, v.along) - progress(v.dir, laneCenter(entryDir, v.lane))
    } else {
      entryDir = v.dir
      d = -distanceToTurnPoint(v)
    }
    if (d < -R || d > R) continue
    const cornerProgress = progress(entryDir, laneCenter(targetDirection(entryDir, v.turn), v.lane))
    const key = `${entryDir}:${v.lane}`
    if (!blocks.has(key)) blocks.set(key, [])
    blocks.get(key).push({
      source: v,
      sourceProgress: cornerProgress + d,
      rear: cornerProgress + curveEntryOffset(d, R) - v.length / 2 - v.width / 2,
    })
  }
  return blocks
}

const DIRS = ['north', 'south', 'east', 'west']

// Convert a forward distance back into an `along` delta for the direction.
function applyForward(dir, along, forwardDelta) {
  switch (dir) {
    case 'north':
    case 'west':
      return along + forwardDelta
    case 'south':
    case 'east':
      return along - forwardDelta
    default:
      return along + forwardDelta
  }
}

// Forward distance from a vehicle's centre to the stop line (positive = still
// before it).
function distanceToStopLine(dir, along) {
  return progress(dir, stopLineAlong(dir)) - progress(dir, along)
}

// Step all vehicles. Mutates vehicles in place. Returns { exited } with the
// vehicles that left this step (for metrics) and leaves EXITED ones flagged so
// the engine can remove them.
export function stepMovement(vehicles, { dt, lights, weatherKey, simTime = 0 }) {
  const weather = WEATHER[weatherKey] ?? WEATHER.clear
  const targetSpeed = VEHICLE.baseSpeed * weather.speedFactor
  const accel = VEHICLE.accel * weather.accelFactor
  // Longer stopping distances in bad weather = gentler braking.
  const brakeDecel = VEHICLE.decel / weather.stoppingFactor

  // Who may enter the box, and who must slow for an emergency vehicle.
  const plan = planIntersectionAccess(vehicles, lights, simTime)

  // Group vehicles by (dir, lane) and sort by forward progress descending so
  // the leader (closest to the intersection) is first. Car-following then just
  // looks at the vehicle immediately ahead.
  const lanes = new Map()
  for (const v of vehicles) {
    if (v.status === VEHICLE_STATUS.EXITED) continue
    const key = `${v.dir}:${v.lane}`
    if (!lanes.has(key)) lanes.set(key, [])
    lanes.get(key).push(v)
  }

  // Vehicles sweeping through a turn still partly block their entry lane, so
  // followers keep behind where the turner is drawn on its curve.
  const turnBlocks = turningLaneBlocks(vehicles)

  const exited = []

  for (const [, group] of lanes) {
    group.sort((a, b) => progress(b.dir, b.along) - progress(a.dir, a.along))

    for (let i = 0; i < group.length; i++) {
      const v = group[i]
      const ahead = i > 0 ? group[i - 1] : null
      const access = plan.get(v.id)

      const light = lights[v.dir]
      const committed = pastStopLine(v.dir, v.along)
      let cruise = v.emergency ? targetSpeed * VEHICLE.emergencySpeedBonus : targetSpeed
      if (access?.creep) cruise = Math.min(cruise, INTERSECTION.yieldSpeed)

      // Determine the max forward distance the vehicle may travel this step.
      let maxForward = Infinity

      // 1) Respect the vehicle ahead (keep minGap between bumpers).
      if (ahead) {
        const gap =
          progress(v.dir, ahead.along) -
          progress(v.dir, v.along) -
          (ahead.length / 2 + v.length / 2) -
          VEHICLE.minGap
        maxForward = Math.min(maxForward, Math.max(0, gap))
      }

      // 1b) Stay behind a vehicle turning out of this lane.
      for (const b of turnBlocks.get(`${v.dir}:${v.lane}`) ?? []) {
        if (b.source === v || progress(v.dir, v.along) >= b.sourceProgress) continue
        const gap = b.rear - progress(v.dir, v.along) - v.length / 2 - VEHICLE.minGap
        maxForward = Math.min(maxForward, Math.max(0, gap))
      }

      // 2) Respect the signal (regular vehicles only) if not yet committed.
      //    A flashing red works like a stop sign: stop at the line, then the
      //    access plan below decides when it is this vehicle's turn.
      const flashing = light === LIGHT.FLASH_RED
      if (canSneak(v, vehicles, lights)) v.sneaking = true
      if (!v.emergency && !committed && light !== LIGHT.GREEN && !(flashing && v.stopDone) && !v.sneaking) {
        // Stop at the stop line (leave the front bumper just before it).
        const distLine = gapToStopLine(v.dir, v.along, v.length)
        // On yellow, if too close to stop safely, allow crossing (dilemma zone).
        const braking = (v.speed * v.speed) / (2 * VEHICLE.decel) * weather.stoppingFactor
        const canStop = distLine >= braking
        if (light === LIGHT.RED || flashing || canStop) {
          maxForward = Math.min(maxForward, Math.max(0, distLine))
        }
      }

      // 2b) Yield to an oncoming left turner already committed to its turn,
      //     if there is still room to stop at the line.
      if (!committed && yieldsToCommittedLeft(v, vehicles)) {
        const distLine = gapToStopLine(v.dir, v.along, v.length)
        const braking = ((v.speed * v.speed) / (2 * VEHICLE.decel)) * weather.stoppingFactor
        if (distLine >= braking) maxForward = Math.min(maxForward, Math.max(0, distLine))
      }

      // 3) Respect the box access plan. Before the stop line, hold at the stop
      //    line; past it, hold at the box edge.
      if (access?.hold) {
        const distHold = committed
          ? gapToBox(v.dir, v.along, v.length)
          : gapToStopLine(v.dir, v.along, v.length)
        maxForward = Math.min(maxForward, Math.max(0, distHold))
      }

      // 4) Turns. Left turns wait behind the stop line while oncoming traffic
      //    has priority. Everyone stops on the corner, then swings onto the
      //    outbound lane once the gap is clear.
      const holdTurn = turnHoldDistance(v, vehicles, lights)
      if (holdTurn != null) {
        maxForward = Math.min(maxForward, Math.max(0, holdTurn))
      }

      // Desired speed: the cruise speed, capped so we can still stop within
      // the room we have (smooth braking instead of stopping dead).
      let desired = cruise
      if (Number.isFinite(maxForward)) {
        desired = Math.min(desired, Math.sqrt(2 * brakeDecel * maxForward))
      }

      // Move current speed toward desired via accel/brake limits.
      if (desired > v.speed) {
        v.speed = Math.min(desired, v.speed + accel * dt)
      } else {
        v.speed = Math.max(desired, v.speed - brakeDecel * dt)
      }
      // No room to move at all: the vehicle is stationary.
      if (maxForward <= 1e-6 || v.speed < 0.5) v.speed = 0

      const forward = Math.min(v.speed * dt, maxForward)
      v.along = applyForward(v.dir, v.along, forward)
      v.targetSpeed = desired
      commitLeftTurn(v, vehicles, lights)
      if (distanceToTurnPoint(v) <= 1 && turnAllowed(v, vehicles, lights)) {
        applyTurn(v)
      }

      // All-way stop bookkeeping: a vehicle counts as stopped once it has
      // been at rest at the line for ALL_WAY_STOP.stopDwell seconds. The time
      // it finished stopping decides its turn.
      if (flashing && !v.emergency && !v.stopDone && !pastStopLine(v.dir, v.along)) {
        const atLine = gapToStopLine(v.dir, v.along, v.length) <= ALL_WAY_STOP.lineTolerance
        v.stopTimer = atLine && v.speed === 0 ? (v.stopTimer ?? 0) + dt : 0
        if (v.stopTimer >= ALL_WAY_STOP.stopDwell) {
          v.stopDone = true
          v.stopArrival = simTime
        }
      }

      // Hotspot bookkeeping: dwell is the time continuously stopped in the zone.
      if (inHotspot(v)) {
        if (v.arrivalTime == null) v.arrivalTime = simTime
        v.dwell = v.speed === 0 ? v.dwell + dt : 0
      } else {
        v.dwell = 0
      }

      // Status + waiting-time bookkeeping. Leaving the box is not an exit:
      // the vehicle keeps its lane until it passes the edge of the world.
      if (offWorld(v.dir, v.along)) {
        if (v.status !== VEHICLE_STATUS.EXITED) {
          v.status = VEHICLE_STATUS.EXITED
          v.exitTime = null // engine stamps sim time
          exited.push(v)
        }
      } else if (pastStopLine(v.dir, v.along) && !clearedIntersection(v.dir, v.along)) {
        v.status = VEHICLE_STATUS.CROSSING
      } else if (v.speed === 0 && !pastStopLine(v.dir, v.along)) {
        v.status = VEHICLE_STATUS.QUEUED
        v.waitTime += dt
      } else {
        v.status = VEHICLE_STATUS.MOVING
      }
    }
  }

  return { exited }
}

// Export helpers for sensors/tests.
export { progress, distanceToStopLine }
