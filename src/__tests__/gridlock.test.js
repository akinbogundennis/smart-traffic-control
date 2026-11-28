// Regression: traffic must keep flowing on green in every mode and weather.
//
// Bug: a left turner caught past the stop line when its light changed kept
// yielding to oncoming cars that were stopped at their own red light. It
// never finished the turn, so the intersection box stayed "occupied" and the
// cross street could not move on its green. Queues then grew without limit.

import { describe, expect, it } from 'vitest'
import { createEngine, runFor, snapshot } from '../simulation/SimulationEngine.js'
import { createGenerator, makeVehicle } from '../simulation/VehicleGenerator.js'
import { createRng } from '../utils/rng.js'
import { FIXED_DT, LIGHT, TURN } from '../utils/constants.js'
import { gapToStopLine, pastStopLine, stopLineAlong } from '../utils/geometry.js'
import { turnAllowed } from '../simulation/turns.js'

function car(dir, lane, turn, along, speed = 0) {
  const v = makeVehicle(createGenerator(), createRng('g'), { dir, lane, simTime: 0, type: 'car', emergency: false, turn })
  return Object.assign(v, { along, speed })
}

describe('left turners do not yield to traffic held by a red light', () => {
  it('lets a left turner in the box finish once oncoming traffic has a red', () => {
    // North left turner just past its stop line; south car waiting at its line.
    const turner = car('north', 0, TURN.LEFT, stopLineAlong('north') + 5)
    const oncoming = car('south', 0, TURN.STRAIGHT, stopLineAlong('south') + 12)
    expect(pastStopLine('north', turner.along)).toBe(true)
    expect(gapToStopLine('south', oncoming.along, oncoming.length)).toBeLessThan(3)

    const nsRed = { north: LIGHT.RED, south: LIGHT.RED, east: LIGHT.GREEN, west: LIGHT.GREEN }
    const nsGreen = { north: LIGHT.GREEN, south: LIGHT.GREEN, east: LIGHT.RED, west: LIGHT.RED }
    expect(turnAllowed(turner, [turner, oncoming], nsGreen)).toBe(false) // oncoming may go: yield
    expect(turnAllowed(turner, [turner, oncoming], nsRed)).toBe(true) // oncoming is held: go
  })
})

describe('no gridlock on green', () => {
  const cases = []
  for (const mode of ['adaptive', 'fixed']) {
    for (const weatherKey of ['clear', 'rain', 'fog']) cases.push([mode, weatherKey])
  }

  it.each(cases)('%s control in %s weather keeps traffic moving for 6 minutes', (mode, weatherKey) => {
    for (const seed of ['42', 's2', 's3']) {
      const e = createEngine({ mode, weatherKey, totalRate: 0.5, seed })
      const waitingSince = new Map()
      const stillSince = new Map()
      let longest = 0
      let longestStill = 0
      for (let s = 0; s < 360 * 60; s++) {
        runFor(e, FIXED_DT)
        for (const v of e.vehicles) {
          // Any vehicle anywhere that has not moved at all.
          if (v.speed > 0) stillSince.delete(v.id)
          else {
            if (!stillSince.has(v.id)) stillSince.set(v.id, e.clock.simTime)
            longestStill = Math.max(longestStill, e.clock.simTime - stillSince.get(v.id))
          }
          const atGreenLine =
            !v.emergency &&
            e.lights[v.dir] === LIGHT.GREEN &&
            v.speed === 0 &&
            !pastStopLine(v.dir, v.along) &&
            gapToStopLine(v.dir, v.along, v.length) < 3
          if (!atGreenLine) {
            waitingSince.delete(v.id)
            continue
          }
          if (!waitingSince.has(v.id)) waitingSince.set(v.id, e.clock.simTime)
          longest = Math.max(longest, e.clock.simTime - waitingSince.get(v.id))
        }
      }
      // A left turner may wait for a gap in oncoming traffic, and queues are
      // longer in rain and fog because cars are slower, but nobody sits at a
      // green light indefinitely and no vehicle stands still for a minute.
      expect(longest, `${mode}/${weatherKey}/${seed} longest wait at a green line`).toBeLessThan(30)
      expect(longestStill, `${mode}/${weatherKey}/${seed} longest time standing still`).toBeLessThan(60)
      expect(snapshot(e).metrics.processed).toBeGreaterThan(130)
    }
  }, 120_000)
})
