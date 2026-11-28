// Feature: realistic-intersection-visualization, Property 11: Rendering Is Observationally Pure
// Validates: Requirements 7.10, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import { FIXED_DT } from '../../../../utils/constants.js'
import {
  createEngine,
  injectEmergency,
  runFor,
  snapshot,
  updateConfig,
} from '../../../../simulation/SimulationEngine.js'
import { projectVehicles } from '../vehicles/vehicleDescriptor.js'
import { acceptSnapshot, createFrameMap, evaluatePose } from '../vehicles/poseInterpolation.js'
import { signalDescriptors } from '../signals/signalDescriptors.js'
import { hotspotDescriptors } from '../hotspots/hotspotDescriptors.js'
import { weatherLook } from '../weather/weatherDescriptors.js'
import { edgeOpacity } from '../sceneGeometry.js'
import { fitOrthographic } from '../cameraFit.js'

const DIRS = ['north', 'south', 'east', 'west']

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    Object.values(o).forEach(deepFreeze)
  }
  return o
}

// Everything the 3D renderer computes from one snapshot.
function renderEvaluations(snap, frameMap, t) {
  const frozen = deepFreeze(structuredClone(snap))
  const descriptors = projectVehicles(frozen.vehicles)
  acceptSnapshot(frameMap, descriptors, t)
  for (const entry of frameMap.entries.values()) edgeOpacity(evaluatePose(entry, t + 10))
  signalDescriptors(frozen.lights)
  hotspotDescriptors(frozen.readings, true)
  weatherLook(frozen.weatherKey)
  fitOrthographic(640, 640)
}

// A deterministic script of operator actions for one seed.
function script(rng) {
  return {
    mode: rng.chance(0.5) ? 'fixed' : 'adaptive',
    weatherKey: ['clear', 'rain', 'fog'][rng.int(0, 2)],
    totalRate: rng.float(0.3, 1.4),
    emergencyAt: rng.int(20, 120),
    emergencyDir: DIRS[rng.int(0, 3)],
    weatherChangeAt: rng.int(60, 200),
    nextWeather: ['clear', 'rain', 'fog'][rng.int(0, 2)],
  }
}

function run(seed, actions, withRendering) {
  const engine = createEngine({ mode: actions.mode, weatherKey: actions.weatherKey, totalRate: actions.totalRate, seed })
  const frameMap = createFrameMap()
  const trace = []
  for (let s = 0; s < 240; s++) {
    if (s === actions.emergencyAt) injectEmergency(engine, actions.emergencyDir)
    if (s === actions.weatherChangeAt) updateConfig(engine, { weatherKey: actions.nextWeather })
    runFor(engine, FIXED_DT * 2)
    const snap = snapshot(engine)
    if (withRendering) renderEvaluations(snap, frameMap, s * 33)
    trace.push(JSON.stringify(snap))
  }
  return trace
}

describe('Property 11: Rendering Is Observationally Pure', () => {
  it('leaves 100 deterministic simulation runs unchanged', () => {
    const rng = createRng('p11-runs')
    for (let i = 0; i < 100; i++) {
      const seed = `iso-${i}`
      const actions = script(rng)
      const plain = run(seed, actions, false)
      const rendered = run(seed, actions, true)
      expect(rendered).toEqual(plain)
    }
  }, 120_000)
})
