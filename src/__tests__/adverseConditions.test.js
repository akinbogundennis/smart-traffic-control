// Weather-aware adaptive timing, the adverse-weather warning, and the
// signal-failure all-way stop.

import { describe, expect, it } from 'vitest'
import { computeGreen, clearRangeFor, hotspotRelease, minGreenFor } from '../controllers/AdaptiveController.js'
import { createEngine, runFor, snapshot, updateConfig, injectEmergency } from '../simulation/SimulationEngine.js'
import { ALL_WAY_STOP, FIXED_DT, LIGHT, PHASES, TIMING, WEATHER } from '../utils/constants.js'
import { gapToStopLine, inBox, pastStopLine } from '../utils/geometry.js'

function readings(nsQueue, opts = {}) {
  const base = { count: 0, queueLength: 0, arrivalRate: 0, avgWait: 0, avgSpeed: 0, occupancy: 0, hotspotCount: 0, hotspotStopped: 0, hotspotDwell: 0, nearestGap: Infinity, crossing: 0 }
  return {
    north: { ...base, queueLength: nsQueue, nearestGap: opts.nsGap ?? Infinity },
    south: { ...base, nearestGap: opts.nsGap ?? Infinity },
    east: { ...base, hotspotCount: 1, hotspotStopped: 1, hotspotDwell: opts.dwell ?? 3 },
    west: { ...base },
  }
}

describe('weather-aware adaptive timing', () => {
  it('gives longer greens and higher minimums in rain and fog', () => {
    for (const q of [0, 3, 8]) {
      const clear = computeGreen(readings(q), 'NS', WEATHER.clear)
      const rain = computeGreen(readings(q), 'NS', WEATHER.rain)
      const fog = computeGreen(readings(q), 'NS', WEATHER.fog)
      expect(rain).toBeGreaterThanOrEqual(clear)
      expect(fog).toBeGreaterThanOrEqual(rain)
      expect(fog).toBeLessThanOrEqual(TIMING.maxGreen)
    }
    expect(minGreenFor(WEATHER.clear)).toBe(TIMING.minGreen)
    expect(minGreenFor(WEATHER.fog)).toBeGreaterThan(minGreenFor(WEATHER.rain))
    expect(computeGreen(readings(0), 'NS', WEATHER.fog)).toBeGreaterThanOrEqual(minGreenFor(WEATHER.fog))
  })

  it('needs a longer clear distance before a hotspot early release in bad weather', () => {
    for (const dwell of [1.5, 3, 6, 20]) {
      expect(clearRangeFor(dwell, WEATHER.rain)).toBeGreaterThan(clearRangeFor(dwell, WEATHER.clear))
      expect(clearRangeFor(dwell, WEATHER.fog)).toBeGreaterThan(clearRangeFor(dwell, WEATHER.rain))
    }
    // An oncoming car 200 px out: clear weather releases, fog waits.
    const r = readings(0, { nsGap: 200, dwell: 6 })
    expect(hotspotRelease(r, 'NS', 'EW', 20, WEATHER.clear)).not.toBeNull()
    expect(hotspotRelease(r, 'NS', 'EW', 20, WEATHER.fog)).toBeNull()
    // And fog also needs more green elapsed before any early release.
    const far = readings(0, { dwell: 6 })
    expect(hotspotRelease(far, 'NS', 'EW', 7, WEATHER.clear)).not.toBeNull()
    expect(hotspotRelease(far, 'NS', 'EW', 7, WEATHER.fog)).toBeNull()
  })

  it('keeps clear-weather behaviour unchanged when no weather is given', () => {
    expect(computeGreen(readings(4), 'NS')).toBe(computeGreen(readings(4), 'NS', WEATHER.clear))
    expect(clearRangeFor(3)).toBe(clearRangeFor(3, WEATHER.clear))
  })
})

describe('adverse weather warning', () => {
  it('shows a caution advisory in rain and fog, none when clear', () => {
    expect(snapshot(createEngine({ weatherKey: 'clear' })).advisory).toBeNull()
    for (const key of ['rain', 'fog']) {
      const snap = snapshot(createEngine({ weatherKey: key }))
      expect(snap.advisory.title).toMatch(/CAUTION/)
      expect(snap.advisory.message).toMatch(/proceed with caution/i)
      expect(snap.events.some((e) => e.kind === 'warning' && /warning activated/.test(e.text))).toBe(true)
    }
  })

  it('logs activation and deactivation when the weather changes mid-run', () => {
    const e = createEngine({ weatherKey: 'clear', seed: 'warn' })
    runFor(e, 2)
    updateConfig(e, { weatherKey: 'fog' })
    expect(snapshot(e).advisory?.sign).toBe('LOW VISIBILITY')
    updateConfig(e, { weatherKey: 'clear' })
    expect(snapshot(e).advisory).toBeNull()
    const texts = snapshot(e).events.map((x) => x.text)
    expect(texts.some((t) => /warning activated: CAUTION · FOG/.test(t))).toBe(true)
    expect(texts.some((t) => /caution warning deactivated/.test(t))).toBe(true)
  })
})

describe('signal failure: all-way stop', () => {
  it('flashes red on every approach and skips signal control', () => {
    const e = createEngine({ signalFailure: true, totalRate: 0.6, seed: 'sf' })
    runFor(e, 30)
    const snap = snapshot(e)
    expect(snap.signalFailure).toBe(true)
    expect(Object.values(snap.lights)).toEqual([LIGHT.FLASH_RED, LIGHT.FLASH_RED, LIGHT.FLASH_RED, LIGHT.FLASH_RED])
    expect(snap.events.some((x) => /Signal failure/.test(x.text))).toBe(true)
    expect(snap.events.some((x) => x.kind === 'adaptive')).toBe(false)
  })

  it.each([
    [0.4, 'sf-low'],
    [1.0, 'sf-busy'],
  ])('makes every car stop first, never mixes conflicting roads, and keeps moving (rate %f)', (rate, seed) => {
    const e = createEngine({ signalFailure: true, totalRate: rate, seed })
    const crossed = new Set()
    const waitingSince = new Map()
    let maxWaitAtLine = 0
    for (let s = 0; s < 240 * 60; s++) {
      if (s === 30 * 60) injectEmergency(e, 'west')
      runFor(e, FIXED_DT)
      const ns = e.vehicles.some((v) => PHASES.NS.includes(v.dir) && !v.turned && inBox(v.dir, v.along, v.length))
      const ew = e.vehicles.some((v) => PHASES.EW.includes(v.dir) && !v.turned && inBox(v.dir, v.along, v.length))
      expect(ns && ew).toBe(false)
      for (const v of e.vehicles) {
        if (v.emergency) continue
        if (pastStopLine(v.dir, v.along) && !crossed.has(v.id)) {
          crossed.add(v.id)
          expect(v.stopDone).toBe(true) // stopped at the line before crossing
        }
        if (v.stopDone && !pastStopLine(v.dir, v.along)) {
          if (!waitingSince.has(v.id)) waitingSince.set(v.id, e.clock.simTime)
          maxWaitAtLine = Math.max(maxWaitAtLine, e.clock.simTime - waitingSince.get(v.id))
          expect(gapToStopLine(v.dir, v.along, v.length)).toBeLessThanOrEqual(ALL_WAY_STOP.lineTolerance + 1e-9)
        }
      }
    }
    const m = snapshot(e).metrics
    expect(crossed.size).toBeGreaterThan(80) // no deadlock
    expect(m.emergencyProcessed).toBe(1) // emergency vehicles still get through
    expect(maxWaitAtLine).toBeLessThan(30) // first come, first served: nobody is starved
  }, 60_000)

  it('serves vehicles in the order they stopped across conflicting roads', () => {
    const e = createEngine({ signalFailure: true, totalRate: 0.7, seed: 'fifo' })
    const order = []
    const done = new Set()
    for (let s = 0; s < 180 * 60; s++) {
      runFor(e, FIXED_DT)
      for (const v of e.vehicles) {
        if (v.emergency || done.has(v.id) || !pastStopLine(v.dir, v.along)) continue
        done.add(v.id)
        order.push({ axis: PHASES.NS.includes(v.dir) ? 'NS' : 'EW', t: v.stopArrival })
      }
    }
    // A vehicle never crosses ahead of one on the other road that stopped
    // more than one arrival bucket (0.5 s) earlier.
    let violations = 0
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        if (order[i].axis !== order[j].axis && order[j].t < order[i].t - 0.5) violations++
      }
    }
    expect(order.length).toBeGreaterThan(50)
    expect(violations).toBe(0)
  }, 60_000)

  it('restores normal signal control and clears stop-sign state when the failure ends', () => {
    const e = createEngine({ signalFailure: true, totalRate: 0.6, seed: 'restore' })
    runFor(e, 20)
    updateConfig(e, { signalFailure: false })
    expect(e.vehicles.every((v) => !v.stopDone && v.stopArrival == null)).toBe(true)
    runFor(e, 5)
    const snap = snapshot(e)
    expect(snap.signalFailure).toBe(false)
    expect(Object.values(snap.lights).some((l) => l === LIGHT.GREEN || l === LIGHT.YELLOW || l === LIGHT.RED)).toBe(true)
    expect(Object.values(snap.lights)).not.toContain(LIGHT.FLASH_RED)
    expect(snap.events.some((x) => /Signal restored/.test(x.text))).toBe(true)
  })
})
