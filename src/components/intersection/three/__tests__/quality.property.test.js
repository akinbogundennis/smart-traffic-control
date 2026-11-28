// Feature: realistic-intersection-visualization, Property 3: Quality Budgets Are Bounded
// Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.8

import { describe, expect, it } from 'vitest'
import { createRng } from '../../../../utils/rng.js'
import {
  CAPS,
  QUALITY,
  TIER_ORDER,
  createFrameMonitor,
  downgradeTier,
  effectiveDpr,
  selectQualityTier,
} from '../quality.js'

const BUDGET_KEYS = ['maxDpr', 'shadowMapSize', 'rainParticles', 'trees', 'shrubs', 'buildings', 'asphaltSegments']

describe('Property 3: Quality Budgets Are Bounded', () => {
  it('declares the exact tier limits', () => {
    expect(QUALITY.high).toMatchObject({ maxDpr: 1.5, antialias: true, shadowMapSize: 1024, rainParticles: 280, trees: 20, shrubs: 16, buildings: 12, asphaltSegments: 28 })
    expect(QUALITY.medium).toMatchObject({ maxDpr: 1.25, antialias: true, shadowMapSize: 512, rainParticles: 160, trees: 12, shrubs: 10, buildings: 8, asphaltSegments: 18 })
    expect(QUALITY.low).toMatchObject({ maxDpr: 1, antialias: false, shadowMapSize: 0, rainParticles: 80, trees: 6, shrubs: 4, buildings: 4, asphaltSegments: 10 })
  })

  it('keeps every tier within the requirement caps', () => {
    for (const key of TIER_ORDER) {
      const t = QUALITY[key]
      expect(t.maxDpr).toBeLessThanOrEqual(CAPS.maxDpr)
      expect(t.shadowMapSize).toBeLessThanOrEqual(CAPS.shadowMapSize)
      expect(t.rainParticles).toBeLessThanOrEqual(CAPS.rainParticles)
    }
  })

  it('bounds effective DPR for 300 generated devices and tiers', () => {
    const rng = createRng('p3-dpr')
    for (let i = 0; i < 300; i++) {
      const tier = TIER_ORDER[rng.int(0, 2)]
      const dpr = rng.chance(0.1) ? NaN : rng.float(0.5, 5)
      const e = effectiveDpr(tier, dpr)
      expect(e).toBeGreaterThanOrEqual(1)
      expect(e).toBeLessThanOrEqual(QUALITY[tier].maxDpr)
      expect(e).toBeLessThanOrEqual(CAPS.maxDpr)
    }
  })

  it('always selects a known tier, conservatively for unknown hints', () => {
    const rng = createRng('p3-select')
    for (let i = 0; i < 300; i++) {
      const cores = rng.chance(0.2) ? undefined : rng.int(1, 32)
      const memoryGb = rng.chance(0.2) ? undefined : rng.int(1, 32)
      expect(TIER_ORDER).toContain(selectQualityTier({ cores, memoryGb }))
    }
    expect(selectQualityTier({})).toBe('medium')
    expect(selectQualityTier({ cores: 2, memoryGb: 16 })).toBe('low')
    expect(selectQualityTier({ cores: 16, memoryGb: 16 })).toBe('high')
  })

  it('only ever downgrades, and never raises any budget', () => {
    for (const key of [...TIER_ORDER, 'bogus']) {
      const next = downgradeTier(key)
      const from = QUALITY[key] ?? QUALITY.low
      for (const b of BUDGET_KEYS) expect(QUALITY[next][b]).toBeLessThanOrEqual(from[b])
    }
    expect(downgradeTier('low')).toBe('low')
  })

  it('reports slow frames only after two slow windows and ignores tab-resume gaps', () => {
    const m = createFrameMonitor()
    let fired = false
    for (let i = 0; i < 60 * 4; i++) fired = m.push(1 / 60) || fired // healthy 4 s
    expect(fired).toBe(false)
    // One slow window (a few frames past 2 s, to clear float rounding).
    for (let i = 0; i < 63; i++) fired = m.push(1 / 30) || fired
    expect(fired).toBe(false)
    expect(m.push(5)).toBe(false) // a resumed tab does not count
    let frames = 0
    while (!fired && frames < 200) {
      fired = m.push(1 / 30)
      frames++
    }
    expect(fired).toBe(true)
    expect(frames).toBeLessThanOrEqual(66) // fires at the end of the second slow window
  })
})
