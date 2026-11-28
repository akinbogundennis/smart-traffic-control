// Roadside "proceed with caution" warning signs, shared by both renderers.
//
// In rain or fog, each approach shows an amber warning sign with two flashing
// beacons, placed on the driver's right well before the stop line, the way a
// "signal ahead" advance warning sign is mounted. Purely visual.

import { C, HALF_ROAD, HEADING } from '../../utils/geometry.js'

export const WARNING_SIGN = Object.freeze({
  upstream: 215, // distance from the intersection centre, along the approach
  lateral: HALF_ROAD + 12, // to the driver's right, on the sidewalk
  flashPeriodMs: 1000, // one on/off cycle per second
})

const DIRS = ['north', 'south', 'east', 'west']

export function warningSignPositions() {
  return DIRS.map((dir) => {
    const f = HEADING[dir]
    // Driver's right is the travel vector turned clockwise (+y is down).
    const right = { x: -f.y, y: f.x }
    return {
      dir,
      x: C - f.x * WARNING_SIGN.upstream + right.x * WARNING_SIGN.lateral,
      y: C - f.y * WARNING_SIGN.upstream + right.y * WARNING_SIGN.lateral,
    }
  })
}

// Shared flash timing: true during the "on" half of each period.
export function flashOn(timeMs, periodMs = WARNING_SIGN.flashPeriodMs) {
  return Math.floor(timeMs / (periodMs / 2)) % 2 === 0
}
