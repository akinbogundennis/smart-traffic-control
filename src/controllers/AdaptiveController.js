// Adaptive, rule-based traffic controller.
//
// Reads virtual sensor data and chooses green durations and phase switches to
// reduce waiting and clear congestion, while never violating signal safety.
//
// Rules implemented (prompt section 5):
//  1. Low demand  -> shorter greens (short min-based greens when queues small).
//  2. Longer queue -> more green time for that direction.
//  3. Both busy    -> green time split by relative demand (served alternately,
//                     each sized to its own demand).
//  4. Anti-starvation: if the waiting (red) phase exceeds maxWaitThreshold, it
//                     is served next regardless of relative demand.
//  5. Min/max green enforced via clamp.
//  6. No conflicting greens (guaranteed by the shared phase model).
//  7. Safe yellow + all-red transitions (handled by TrafficSignal).
//  8. Weather: rain and fog scale green time up (slower discharge), add to
//             every minimum green, and require the opposing road to be empty
//             over a longer distance before an early hotspot release. Yellow
//             and all-red are lengthened by the signal's weather presets.
//  9. Emergency priority handled by EmergencyPriorityController, layered on top.
// 10. Hotspot early release: a vehicle stopped in a red approach's hotspot, with
//     the green approach empty, ends the green early (see hotspotRelease).
//
// Hysteresis: the active phase keeps the green until it has served its computed
// duration OR the opposing phase's demand exceeds the active one by switchMargin
// AND a minimum green has elapsed. This prevents rapid flip-flopping.

import {
  TIMING,
  ADAPTIVE,
  HOTSPOT,
  PHASES,
  WEATHER,
  opposingPhase,
} from '../utils/constants.js'
import { isInGreen, requestPhaseChange } from '../simulation/TrafficSignal.js'
import { phaseQueue, phaseAvgWait, maxWaitAcross } from '../simulation/TrafficSensors.js'

function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x))
}

export function createAdaptiveController() {
  return {
    mode: 'adaptive',
    // Per-phase "red wait" timers: how long each phase has been waiting (red).
    redWait: { NS: 0, EW: 0 },
    currentGreenDuration: ADAPTIVE.baseGreen,
  }
}

// Compute the green time a phase deserves from its queue + average wait.
// In adverse weather, queues discharge more slowly, so the green is scaled up
// and the minimum is raised.
export function computeGreen(readings, phaseKey, weather = WEATHER.clear) {
  const dirs = PHASES[phaseKey]
  const q = phaseQueue(readings, dirs)
  const wait = phaseAvgWait(readings, dirs)
  const green = (ADAPTIVE.baseGreen + ADAPTIVE.queueWeight * q + ADAPTIVE.waitWeight * wait) * (weather.greenFactor ?? 1)
  return clamp(green, minGreenFor(weather), TIMING.maxGreen)
}

export function minGreenFor(weather = WEATHER.clear) {
  return TIMING.minGreen + (weather.minGreenExtra ?? 0)
}

// How far out the active approach must be empty before we cut its green for a
// waiting vehicle. The longer that vehicle has sat stopped in the hotspot, the
// smaller this range, so a long wait buys an earlier release.
// In rain or fog, vehicles are slower and need longer to stop, so the range is
// scaled up by the weather's clearRangeFactor.
export function clearRangeFor(dwell, weather = WEATHER.clear) {
  const extra = Math.max(0, dwell - HOTSPOT.minDwell)
  const range = Math.max(HOTSPOT.clearRangeMin, HOTSPOT.clearRangeBase - HOTSPOT.clearRangeShrink * extra)
  return range * (weather.clearRangeFactor ?? 1)
}

// Hotspot early release (gap-out).
//
// A vehicle sits stopped in the hotspot of a red approach while the green
// approach has nothing left to serve. Instead of letting it wait out the rest
// of the green timer, release the green now. Returns details of the release, or
// null if the conditions are not met:
//   1. the active green has run at least HOTSPOT.gapOutMinGreen seconds,
//   2. a vehicle on the waiting road has been stopped in its hotspot for at
//      least HOTSPOT.minDwell seconds,
//   3. no vehicle on the active road is within clearRangeFor(dwell) of its stop
//      line (so nothing is cut off, and the range shrinks as dwell grows).
// The yellow and all-red intervals still run, so the switch stays safe.
export function hotspotRelease(readings, activePhase, waitingPhase, greenElapsed, weather = WEATHER.clear) {
  if (greenElapsed < HOTSPOT.gapOutMinGreen + (weather.minGreenExtra ?? 0)) return null

  let dwell = 0
  let dir = null
  for (const d of PHASES[waitingPhase]) {
    const r = readings[d]
    if ((r.hotspotStopped ?? 0) > 0 && (r.hotspotDwell ?? 0) > dwell) {
      dwell = r.hotspotDwell
      dir = d
    }
  }
  if (!dir || dwell < HOTSPOT.minDwell) return null

  const range = clearRangeFor(dwell, weather)
  const activeClear = PHASES[activePhase].every((d) => (readings[d].nearestGap ?? Infinity) > range)
  if (!activeClear) return null

  return { dir, dwell, range }
}

// Advance anti-starvation timers each step (call every step).
export function adaptiveTick(ctrl, signal, dt) {
  const waiting = opposingPhase(signal.phaseKey)
  // The non-active phase accumulates red wait; the active one resets.
  ctrl.redWait[waiting] += dt
  ctrl.redWait[signal.phaseKey] = 0
}

// Decide whether to switch phases. Returns an event description or null.
export function adaptiveDecide(ctrl, signal, { readings, weather }) {
  if (!isInGreen(signal)) return null

  const active = signal.phaseKey
  const waiting = opposingPhase(signal.phaseKey)
  const activeDirs = PHASES[active]
  const waitingDirs = PHASES[waiting]

  const activeQ = phaseQueue(readings, activeDirs)
  const waitingQ = phaseQueue(readings, waitingDirs)

  // Target green for the active phase, recomputed as conditions evolve.
  const targetGreen = computeGreen(readings, active, weather)
  ctrl.currentGreenDuration = targetGreen

  const minElapsed = signal.greenElapsed >= minGreenFor(weather)

  // Rule 4: starvation guard - force a switch if the waiting phase has waited
  // too long, as long as the minimum green has elapsed.
  const starved = ctrl.redWait[waiting] >= TIMING.maxWaitThreshold
  if (starved && minElapsed) {
    const nextGreen = computeGreen(readings, waiting, weather)
    requestPhaseChange(signal, waiting, nextGreen, weather)
    return { type: 'phaseChange', phase: waiting, reason: 'anti-starvation', duration: nextGreen }
  }

  // Hotspot early release: a vehicle has been sitting at the stop line and the
  // green side has nothing coming, so don't make it wait out the timer.
  const release = hotspotRelease(readings, active, waiting, signal.greenElapsed, weather)
  if (release) {
    const nextGreen = computeGreen(readings, waiting, weather)
    const savedGreen = Math.max(0, targetGreen - signal.greenElapsed)
    requestPhaseChange(signal, waiting, nextGreen, weather)
    return {
      type: 'phaseChange',
      phase: waiting,
      reason: `hotspot: ${release.dir} vehicle stopped ${release.dwell.toFixed(1)}s, ${active} approach clear`,
      duration: nextGreen,
      hotspot: { ...release, savedGreen },
    }
  }

  // If nobody is waiting on the active phase but the other side has demand,
  // switch early (rule 1: don't waste green on an empty approach).
  if (activeQ === 0 && waitingQ > 0 && minElapsed) {
    const nextGreen = computeGreen(readings, waiting, weather)
    requestPhaseChange(signal, waiting, nextGreen, weather)
    return { type: 'phaseChange', phase: waiting, reason: 'active approach clear', duration: nextGreen }
  }

  // Hysteresis switch: opposing demand clearly exceeds active demand.
  if (minElapsed && waitingQ - activeQ >= ADAPTIVE.switchMargin && waitingQ > 0) {
    const nextGreen = computeGreen(readings, waiting, weather)
    requestPhaseChange(signal, waiting, nextGreen, weather)
    return { type: 'phaseChange', phase: waiting, reason: 'opposing demand higher', duration: nextGreen }
  }

  // Otherwise, end the green once it has served its computed duration.
  if (signal.greenElapsed >= targetGreen) {
    const nextGreen = computeGreen(readings, waiting, weather)
    requestPhaseChange(signal, waiting, nextGreen, weather)
    return { type: 'phaseChange', phase: waiting, reason: 'green time served', duration: nextGreen }
  }

  return null
}

export { maxWaitAcross }
