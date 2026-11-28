// Feature: realistic-intersection-visualization, Property 9: Weather Effects Are Deterministic and Bounded
// Validates: Requirements 8.1, 8.2, 8.3, 8.4, 10.3

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import { CAPS, QUALITY, TIER_ORDER } from '../quality.js'
import { RAIN_VOLUME, WEATHER_LOOK, initRain, rainCount, stepRain, weatherLook } from '../weather/weatherDescriptors.js'
import { WEATHER } from '../../../../utils/constants.js'

describe('Property 9: Weather Effects Are Deterministic and Bounded', () => {
  it('maps every weather key, with clear as the fallback', () => {
    expect(weatherLook('clear')).toBe(WEATHER_LOOK.clear)
    expect(weatherLook('rain')).toBe(WEATHER_LOOK.rain)
    expect(weatherLook('fog')).toBe(WEATHER_LOOK.fog)
    for (const k of [undefined, null, 'snow', '']) expect(weatherLook(k)).toBe(WEATHER_LOOK.clear)
    // Every simulation weather key has a look.
    for (const k of Object.keys(WEATHER)) expect(weatherLook(k).key).toBe(k)
  })

  it('has no rain or haze when clear, rain and wet road in rain, haze in fog', () => {
    expect(WEATHER_LOOK.clear.rain).toBe(false)
    expect(WEATHER_LOOK.clear.fog).toBeNull()
    expect(WEATHER_LOOK.rain.rain).toBe(true)
    expect(WEATHER_LOOK.rain.asphalt.roughness).toBeLessThan(WEATHER_LOOK.clear.asphalt.roughness)
    expect(WEATHER_LOOK.fog.rain).toBe(false)
    expect(WEATHER_LOOK.fog.fog.far).toBeGreaterThan(WEATHER_LOOK.fog.fog.near)
  })

  it('caps rain particles per tier', () => {
    for (const t of TIER_ORDER) {
      expect(rainCount(t)).toBe(QUALITY[t].rainParticles)
      expect(rainCount(t)).toBeLessThanOrEqual(CAPS.rainParticles)
    }
  })

  it('is deterministic and keeps 200 generated steps inside the rain volume', () => {
    const rng = createRng('p9-rain')
    for (let i = 0; i < 200; i++) {
      const count = rainCount(TIER_ORDER[rng.int(0, 2)])
      const seed = `s${rng.int(0, 5)}`
      const a = initRain(count, seed)
      expect(initRain(count, seed)).toEqual(a)
      const dt = rng.chance(0.2) ? rng.float(1, 120) : rng.float(0, 0.05) // include tab-resume jumps
      const before = Float32Array.from(a)
      stepRain(a, dt)
      for (let j = 0; j < a.length; j += 3) {
        expect(a[j]).toBe(before[j]) // x unchanged
        expect(a[j + 2]).toBe(before[j + 2]) // z unchanged
        expect(Number.isFinite(a[j + 1])).toBe(true)
        expect(a[j + 1]).toBeGreaterThanOrEqual(0)
        expect(a[j + 1]).toBeLessThan(RAIN_VOLUME.height)
        expect(Math.abs(a[j])).toBeLessThanOrEqual(RAIN_VOLUME.halfWidth)
      }
    }
  })

  it('does not change simulation weather settings', () => {
    const before = JSON.stringify(WEATHER)
    for (const k of Object.keys(WEATHER)) weatherLook(k)
    stepRain(initRain(80), 0.5)
    expect(JSON.stringify(WEATHER)).toBe(before)
  })
})
