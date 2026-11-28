// Bounded rendering quality.
//
// Three fixed tiers cap every GPU-heavy setting. A tier is chosen once from
// conservative device hints, and can only step down during a run (after
// sustained slow frames or a lost WebGL context). It never steps back up, so
// quality does not oscillate.

export const QUALITY = Object.freeze({
  high: Object.freeze({
    key: 'high',
    maxDpr: 1.5,
    antialias: true,
    shadowMapSize: 1024,
    rainParticles: 280,
    trees: 20,
    shrubs: 16,
    buildings: 12,
    asphaltSegments: 28,
  }),
  medium: Object.freeze({
    key: 'medium',
    maxDpr: 1.25,
    antialias: true,
    shadowMapSize: 512,
    rainParticles: 160,
    trees: 12,
    shrubs: 10,
    buildings: 8,
    asphaltSegments: 18,
  }),
  low: Object.freeze({
    key: 'low',
    maxDpr: 1,
    antialias: false,
    shadowMapSize: 0, // shadows disabled
    rainParticles: 80,
    trees: 6,
    shrubs: 4,
    buildings: 4,
    asphaltSegments: 10,
  }),
})

export const TIER_ORDER = ['high', 'medium', 'low']

// Hard caps from the requirements; no tier may exceed them.
export const CAPS = Object.freeze({
  maxDpr: 2,
  shadowMapSize: 2048,
  rainParticles: 1000,
  shadowLights: 2,
})

const finite = (v, fallback) => (Number.isFinite(v) ? v : fallback)

// Pick a starting tier from device hints. Unknown values are treated
// conservatively (as a mid-range device).
export function selectQualityTier({ cores, memoryGb } = {}) {
  const c = finite(cores, 4)
  const m = finite(memoryGb, 4)
  if (c <= 2 || m <= 2) return 'low'
  if (c <= 4 || m <= 4) return 'medium'
  return 'high'
}

export function downgradeTier(tierKey) {
  const i = TIER_ORDER.indexOf(tierKey)
  if (i < 0) return 'low'
  return TIER_ORDER[Math.min(i + 1, TIER_ORDER.length - 1)]
}

// The device pixel ratio actually used for a tier.
export function effectiveDpr(tierKey, deviceDpr) {
  const tier = QUALITY[tierKey] ?? QUALITY.low
  const dpr = finite(deviceDpr, 1)
  return Math.max(1, Math.min(dpr, tier.maxDpr, CAPS.maxDpr))
}

// Read device hints in the browser (safe to call anywhere).
export function readCapabilities() {
  if (typeof navigator === 'undefined') return {}
  return { cores: navigator.hardwareConcurrency, memoryGb: navigator.deviceMemory }
}

// Slow-frame detector. Feed it frame deltas (seconds). It reports a
// downgrade after two consecutive 2-second windows averaging under 45 fps.
// Long gaps (tab in background) are ignored.
export function createFrameMonitor({ windowSec = 2, slowFrameSec = 1 / 45, windowsNeeded = 2 } = {}) {
  let elapsed = 0
  let frames = 0
  let slowWindows = 0
  return {
    push(delta) {
      if (!Number.isFinite(delta) || delta <= 0 || delta > 0.25) return false
      elapsed += delta
      frames += 1
      if (elapsed < windowSec) return false
      const mean = elapsed / frames
      slowWindows = mean > slowFrameSec ? slowWindows + 1 : 0
      elapsed = 0
      frames = 0
      if (slowWindows >= windowsNeeded) {
        slowWindows = 0
        return true
      }
      return false
    },
  }
}
