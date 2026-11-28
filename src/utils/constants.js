// Single source of truth for simulation configuration.
//
// All timing values are "configurable simulation assumptions, not real-world
// traffic engineering standards" (per the project prompt).

// ---------------------------------------------------------------------------
// Geometry / directions
// ---------------------------------------------------------------------------

// Four controlled approaches. A vehicle's direction is the side it ENTERS from
// and travels toward the centre.
//   north -> travels downward (south-bound), enters from the top
//   south -> travels upward   (north-bound), enters from the bottom
//   east  -> travels leftward (west-bound),  enters from the right
//   west  -> travels rightward (east-bound), enters from the left
export const DIRECTIONS = ['north', 'south', 'east', 'west']

// Lanes per approach (two inbound lanes each => "four lanes, two on each side"
// for the highway, mirrored on the cross road).
export const LANES_PER_APPROACH = 2

// Two non-conflicting signal groups. North/South run together; East/West run
// together. This guarantees conflicting movements never get green at once.
export const PHASES = {
  NS: ['north', 'south'],
  EW: ['east', 'west'],
}
export const PHASE_KEYS = ['NS', 'EW']

export function phaseOfDirection(dir) {
  return PHASES.NS.includes(dir) ? 'NS' : 'EW'
}

export function opposingPhase(phaseKey) {
  return phaseKey === 'NS' ? 'EW' : 'NS'
}

// ---------------------------------------------------------------------------
// Signal states and controller stages
// ---------------------------------------------------------------------------

export const LIGHT = {
  RED: 'red',
  YELLOW: 'yellow',
  GREEN: 'green',
  // Signal failure: every head flashes red and the intersection runs as an
  // all-way stop.
  FLASH_RED: 'flashRed',
}

// All-way stop rules used while the signal has failed. A vehicle must come to
// a full stop at the line for STOP_DWELL seconds before it may proceed. Order
// of arrival at the line decides who goes next.
export const ALL_WAY_STOP = Object.freeze({
  stopDwell: 0.6, // s stopped at the line before the vehicle counts as stopped
  lineTolerance: 2.5, // px: how close to the line the front bumper must be
})

// Stage within a signal cycle. ALL_RED is the safety clearance interval.
export const STAGE = {
  GREEN: 'green',
  YELLOW: 'yellow',
  ALL_RED: 'allRed',
}

export const MODE = {
  FIXED: 'fixed',
  ADAPTIVE: 'adaptive',
}

// ---------------------------------------------------------------------------
// Signal timing (seconds) - prompt section 5 suggested parameters
// ---------------------------------------------------------------------------

export const TIMING = {
  minGreen: 10,
  maxGreen: 60,
  defaultGreen: 25,
  yellow: 3,
  allRed: 2,
  maxWaitThreshold: 90, // anti-starvation ceiling
}

// Adaptive green-time formula weights:
//   greenTime = clamp(baseGreen + queueWeight*queueLen + waitWeight*avgWait, min, max)
export const ADAPTIVE = {
  baseGreen: 12,
  queueWeight: 2.2, // seconds of green added per queued vehicle
  waitWeight: 0.25, // seconds of green added per second of average wait
  // Hysteresis: the active phase only yields if the opposing demand exceeds the
  // current demand by this margin (prevents rapid flip-flopping).
  switchMargin: 2,
}

// ---------------------------------------------------------------------------
// Hotspot sensor - a detection zone just upstream of each stop line.
//
// The sensor measures how long a vehicle has been continuously stopped inside
// the zone (its "dwell"). The adaptive controller uses dwell plus presence
// detection on the opposing approach to release a green early when nothing is
// coming, instead of making a lone vehicle wait out the timer.
// ---------------------------------------------------------------------------

export const HOTSPOT = {
  length: 100, // px upstream of the stop line (measured from the front bumper)
  minDwell: 1.5, // s a vehicle must sit stopped before it can trigger a release
  gapOutMinGreen: 6, // s the active green must have run before an early release
  // The active approach must be empty out to `clearRange` px from its stop
  // line. The longer the waiting vehicle has sat, the smaller that range gets
  // (down to clearRangeMin), so patience is rewarded with a faster release.
  clearRangeBase: 280,
  clearRangeShrink: 30, // px of required clear range given up per second of dwell
  clearRangeMin: 100,
}

// ---------------------------------------------------------------------------
// Intersection access rules (who may enter the box, and when)
// ---------------------------------------------------------------------------

export const INTERSECTION = {
  emergencyAlertRange: 260, // px from the box edge at which an emergency vehicle claims the box
  yieldSpeed: 18, // px/s: speed cap for cars ahead of an emergency vehicle on its road
  yieldRange: 240, // px: how far ahead of an emergency vehicle cars slow down
  arrivalBucket: 0.5, // s: arrivals within one bucket count as simultaneous
}

// Lane index used by emergency vehicles. 0.5 is the dashed line between the two
// inbound lanes, so an emergency vehicle rides alongside queued traffic without
// overlapping either lane.
export const EMERGENCY_LANE = 0.5

// ---------------------------------------------------------------------------
// Weather - affects movement AND signal timing (prompt section 7)
// ---------------------------------------------------------------------------

// Adaptive-control adjustments per weather:
//   greenFactor       scales computed green time (slower discharge needs more)
//   minGreenExtra     seconds added to every minimum green before a switch
//   clearRangeFactor  scales the distance the opposing road must be empty
//                     before the hotspot sensor may end a green early
// advisory (null in clear weather) drives the "proceed with caution" warning.
export const WEATHER = {
  clear: {
    label: 'Clear',
    speedFactor: 1.0, // multiplier on vehicle target speed
    accelFactor: 1.0, // multiplier on acceleration
    yellow: TIMING.yellow,
    allRed: TIMING.allRed,
    stoppingFactor: 1.0, // multiplier on stopping distance
    greenFactor: 1.0,
    minGreenExtra: 0,
    clearRangeFactor: 1.0,
    advisory: null,
  },
  rain: {
    label: 'Heavy Rain',
    speedFactor: 0.72,
    accelFactor: 0.7,
    yellow: TIMING.yellow + 1,
    allRed: TIMING.allRed + 1.5,
    stoppingFactor: 1.6,
    greenFactor: 1.15,
    minGreenExtra: 2,
    clearRangeFactor: 1.4,
    advisory: {
      title: 'CAUTION · HEAVY RAIN',
      message: 'Wet road. Slow down and proceed with caution.',
      sign: 'WET ROAD',
    },
  },
  fog: {
    label: 'Fog',
    speedFactor: 0.6,
    accelFactor: 0.8,
    yellow: TIMING.yellow + 2,
    allRed: TIMING.allRed + 2,
    stoppingFactor: 1.4,
    greenFactor: 1.25,
    minGreenExtra: 4,
    clearRangeFactor: 1.6,
    advisory: {
      title: 'CAUTION · FOG',
      message: 'Low visibility. Slow down and proceed with caution.',
      sign: 'LOW VISIBILITY',
    },
  },
}
export const WEATHER_KEYS = Object.keys(WEATHER)

// ---------------------------------------------------------------------------
// Traffic volume presets - total vehicles/second across all approaches
// ---------------------------------------------------------------------------

export const VOLUME = {
  low: { label: 'Low Traffic', rate: 0.2 },
  normal: { label: 'Normal Traffic', rate: 0.5 },
  rush: { label: 'Rush Hour', rate: 0.95 },
  heavy: { label: 'Heavy Congestion', rate: 1.5 },
  custom: { label: 'Custom', rate: 0.5 },
}
export const VOLUME_KEYS = Object.keys(VOLUME)

// Default per-direction demand weights (relative share of arrivals). Used when
// volume is not "custom"; custom lets the operator set each direction.
export const DEFAULT_DEMAND = { north: 1, south: 1, east: 1, west: 1 }

// ---------------------------------------------------------------------------
// Vehicle physics (world units = pixels; time = seconds)
// ---------------------------------------------------------------------------

export const VEHICLE = {
  length: 22,
  width: 12,
  minGap: 8, // bumper gap when queued
  baseSpeed: 70, // px/s free-flow target speed (clear weather)
  accel: 55, // px/s^2
  decel: 120, // px/s^2 (braking)
  emergencySpeedBonus: 1.25, // emergency vehicles move a bit faster
}

export const VEHICLE_STATUS = {
  APPROACHING: 'approaching',
  QUEUED: 'queued',
  MOVING: 'moving',
  CROSSING: 'crossing',
  EXITED: 'exited',
}

// Turns. Lane 0 (nearest the centre line) may turn left; lane 1 (outer) may
// turn right. Straight is allowed from either. Emergency vehicles go straight.
export const TURN = {
  STRAIGHT: 'straight',
  LEFT: 'left',
  RIGHT: 'right',
}
// Chance a spawned vehicle takes the turn its lane allows. The rest go straight,
// so the mix is about 70% straight, 15% left, 15% right.
export const TURN_CHANCE = 0.3

export const VEHICLE_TYPE = {
  CAR: 'car',
  TRUCK: 'truck',
  BUS: 'bus',
  EMERGENCY: 'emergency',
}

// ---------------------------------------------------------------------------
// Simulation clock
// ---------------------------------------------------------------------------

export const SPEED_OPTIONS = [1, 2, 5]
// Fixed physics step for determinism. The clock accumulates real elapsed time
// (scaled by sim speed) and advances the world in steps of this size.
export const FIXED_DT = 1 / 60
