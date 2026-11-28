// Focused lane-to-turn assignment tests for the vehicle generator.

import { describe, expect, it } from 'vitest'
import { createGenerator, generate, makeVehicle } from '../simulation/VehicleGenerator.js'
import { createRng } from '../utils/rng.js'
import { DIRECTIONS, TURN, VEHICLE_TYPE } from '../utils/constants.js'

const REQUIRED_NON_EMERGENCY_ASSIGNMENTS = [
  `0:${TURN.STRAIGHT}`,
  `0:${TURN.LEFT}`,
  `1:${TURN.STRAIGHT}`,
  `1:${TURN.RIGHT}`,
]

function expectLaneCompatibleTurn(vehicle) {
  const allowedTurns = vehicle.lane === 0
    ? [TURN.STRAIGHT, TURN.LEFT]
    : [TURN.STRAIGHT, TURN.RIGHT]

  expect([0, 1]).toContain(vehicle.lane)
  expect(allowedTurns).toContain(vehicle.turn)
}

describe('vehicle generator lane-to-turn assignments', () => {
  it('Feature: lane-direction-arrows, Property 4: Existing turn assignment remains lane-compatible', () => {
    const observedApproaches = new Set()
    const observedAssignments = new Set()
    const demand = Object.fromEntries(DIRECTIONS.map((dir) => [dir, 1]))

    for (let seed = 0; seed < 128; seed++) {
      const spawned = generate(createGenerator(), createRng(`lane-turn-${seed}`), {
        dt: 1,
        simTime: seed,
        demand,
        totalRate: DIRECTIONS.length,
      })

      for (const vehicle of spawned) {
        expect(vehicle.emergency).toBe(false)
        expectLaneCompatibleTurn(vehicle)
        observedApproaches.add(vehicle.dir)
        observedAssignments.add(`${vehicle.lane}:${vehicle.turn}`)
      }
    }

    expect(observedApproaches).toEqual(new Set(DIRECTIONS))
    expect(observedAssignments).toEqual(new Set(REQUIRED_NON_EMERGENCY_ASSIGNMENTS))
  })

  it('assigns straight movement to emergency vehicles for varied construction inputs', () => {
    const gen = createGenerator()
    const rng = createRng('emergency-turn-assignment')

    for (const dir of DIRECTIONS) {
      for (const lane of [0, 1]) {
        for (const requestedTurn of Object.values(TURN)) {
          const vehicle = makeVehicle(gen, rng, {
            dir,
            lane,
            simTime: 0,
            type: VEHICLE_TYPE.CAR,
            emergency: true,
            turn: requestedTurn,
          })

          expect(vehicle.dir).toBe(dir)
          expect(vehicle.lane).toBe(lane)
          expect(vehicle.emergency).toBe(true)
          expect(vehicle.type).toBe(VEHICLE_TYPE.EMERGENCY)
          expect(vehicle.turn).toBe(TURN.STRAIGHT)
        }
      }
    }
  })
})

// **Validates: Requirements 4.1, 4.2, 4.3**
