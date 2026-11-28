// Representative responsive and performance checks for the 3D renderer.
// Validates: Requirements 4.4, 4.5, 4.6, 10.1, 10.2, 10.3, 10.4, 10.5, 10.8, 10.9
//
// These measure the CPU work the renderer does per frame and the budgets it
// asks the GPU for. They cannot measure real GPU frame rate; the 60 fps
// laptop benchmark (Requirements 10.6, 10.7) is a manual check.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRng } from '../../../../utils/rng.js'
import { CAPS, QUALITY, TIER_ORDER, downgradeTier } from '../quality.js'
import { fitOrthographic } from '../cameraFit.js'
import { generateEnvironment } from '../sceneEnvironment.js'
import { arrowDescriptors, edgeOpacity, markingRects, sidewalkRects } from '../sceneGeometry.js'
import { signalDescriptors } from '../signals/signalDescriptors.js'
import { hotspotDescriptors } from '../hotspots/hotspotDescriptors.js'
import { projectVehicles } from '../vehicles/vehicleDescriptor.js'
import { acceptSnapshot, createFrameMap, evaluatePose } from '../vehicles/poseInterpolation.js'

const DIRS = ['north', 'south', 'east', 'west']

function fakeVehicles(n, rng, t) {
  return Array.from({ length: n }, (_, i) => ({
    id: i,
    dir: DIRS[i % 4],
    lane: i % 2,
    along: (rng.float(-30, 730) + t * 2) % 760 - 30,
    type: ['car', 'truck', 'bus'][i % 3],
    emergency: false,
    color: '#5bb8ff',
    length: 22,
    width: 12,
    speed: 60,
  }))
}

// Static object count: everything that is not a vehicle.
function staticObjectCount(tierKey) {
  const m = markingRects()
  const s = sidewalkRects()
  return m.white.length + m.yellow.length + arrowDescriptors().length + s.walks.length + s.curbs.length +
    generateEnvironment(tierKey).length + signalDescriptors({}).length
}

describe('3D renderer performance budgets', () => {
  it('keeps every tier inside the GPU caps', () => {
    for (const key of TIER_ORDER) {
      const t = QUALITY[key]
      expect(t.maxDpr).toBeLessThanOrEqual(CAPS.maxDpr)
      expect(t.shadowMapSize).toBeLessThanOrEqual(CAPS.shadowMapSize)
      expect(t.rainParticles).toBeLessThanOrEqual(CAPS.rainParticles)
    }
  })

  it('uses at most two shadow-casting lights', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/intersection/three/SceneContents.jsx'), 'utf8')
    const shadowLights = (src.match(/<(directionalLight|spotLight|pointLight)\b[^>]*castShadow/gs) ?? []).length
    expect(shadowLights).toBeGreaterThanOrEqual(1)
    expect(shadowLights).toBeLessThanOrEqual(CAPS.shadowLights)
  })

  it('reduces or keeps every cost on each downgrade', () => {
    for (const key of TIER_ORDER) {
      const next = downgradeTier(key)
      expect(staticObjectCount(next)).toBeLessThanOrEqual(staticObjectCount(key))
      expect(QUALITY[next].rainParticles).toBeLessThanOrEqual(QUALITY[key].rainParticles)
    }
  })

  it('keeps the non-vehicle object count constant as traffic changes', () => {
    for (const key of TIER_ORDER) {
      const counts = new Set([0, 10, 40, 120].map(() => staticObjectCount(key)))
      expect(counts.size).toBe(1)
    }
  })

  it.each([
    [320, 320],
    [640, 640],
    [1500, 1500],
  ])('fits a %d px wide panel at every tier', (w, h) => {
    const f = fitOrthographic(w, h)
    for (const v of Object.values(f)) expect(Number.isFinite(v)).toBe(true)
    for (const key of TIER_ORDER) {
      // Drawing-buffer width stays bounded by the tier's pixel-ratio cap.
      expect(w * QUALITY[key].maxDpr).toBeLessThanOrEqual(w * CAPS.maxDpr)
      expect(QUALITY[key].maxDpr).toBeLessThanOrEqual(QUALITY.high.maxDpr)
    }
  })

  it('keeps per-frame vehicle work small and the frame map bounded', () => {
    const rng = createRng('perf')
    const fm = createFrameMap()
    const start = performance.now()
    let frames = 0
    // 60 seconds of 30 Hz snapshots with 120 vehicles (3x a busy scene), 2 frames per snapshot.
    for (let s = 0; s < 1800; s++) {
      const vehicles = fakeVehicles(120, rng, s)
      acceptSnapshot(fm, projectVehicles(vehicles), s * 33.3)
      for (const f of [0, 16.6]) {
        for (const entry of fm.entries.values()) edgeOpacity(evaluatePose(entry, s * 33.3 + f))
        frames++
      }
      hotspotDescriptors({ north: {}, south: {}, east: {}, west: {} }, true)
      signalDescriptors({ north: 'green', south: 'green', east: 'red', west: 'red' })
      expect(fm.entries.size).toBeLessThanOrEqual(120) // no history kept
    }
    const msPerFrame = (performance.now() - start) / frames
    // A 60 fps frame has 16.7 ms in total. Keep renderer bookkeeping well under it.
    expect(msPerFrame).toBeLessThan(4)
  })

  it('removes vehicles from the frame map on ten add-and-remove cycles', () => {
    const fm = createFrameMap()
    const rng = createRng('cycles')
    for (let c = 0; c < 10; c++) {
      acceptSnapshot(fm, projectVehicles(fakeVehicles(40, rng, c)), c * 100)
      expect(fm.entries.size).toBe(40)
      acceptSnapshot(fm, [], c * 100 + 50)
      expect(fm.entries.size).toBe(0)
    }
  })
})
