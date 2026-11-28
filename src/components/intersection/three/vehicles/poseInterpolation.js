// Smooth vehicle motion between 30 Hz snapshots, without extrapolation.
//
// Each accepted snapshot becomes the new target for every vehicle id. Each
// rendered frame evaluates a pose between where the vehicle was displayed
// when the snapshot arrived and that target. Progress is clamped to [0, 1], so
// a vehicle never moves past the newest snapshot.
//
// Lifetime matches the simulation exactly: a new id appears at its latest
// pose, and an id missing from the snapshot is deleted immediately. Fading at
// the world edge comes from position (see edgeOpacity), not from lifetime.

import { normalizeAngle, travelVectorForYaw } from '../sceneGeometry.js'

export const INTERVAL = Object.freeze({ defaultMs: 1000 / 30, minMs: 16.7, maxMs: 100 })
// Above this jump (world units) in one snapshot, snap instead of sliding
// (for example after a reset).
export const TELEPORT_DISTANCE = 120
const TURN_YAW = 0.35 // radians; a larger heading change is treated as a turn

const clamp01 = (t) => Math.min(1, Math.max(0, t))

export function createFrameMap() {
  return { entries: new Map(), lastAcceptedAt: null }
}

function clampInterval(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return INTERVAL.defaultMs
  return Math.min(INTERVAL.maxMs, Math.max(INTERVAL.minMs, ms))
}

function poseOf(d) {
  return { x: d.x, y: d.y, yaw: d.yaw }
}

// Replace the frame map's targets with a new snapshot's descriptors.
export function acceptSnapshot(frameMap, descriptors, nowMs) {
  const observed = frameMap.lastAcceptedAt == null ? INTERVAL.defaultMs : nowMs - frameMap.lastAcceptedAt
  const durationMs = clampInterval(observed)
  const next = new Map()
  for (const d of descriptors) {
    const prev = frameMap.entries.get(d.id)
    const to = poseOf(d)
    let from = prev ? evaluatePose(prev, nowMs) : to
    if (Math.hypot(to.x - from.x, to.y - from.y) > TELEPORT_DISTANCE) from = to
    next.set(d.id, { descriptor: d, from, to, acceptedAt: nowMs, durationMs })
  }
  frameMap.entries = next
  frameMap.lastAcceptedAt = nowMs
  return frameMap
}

export function shortestAngleLerp(a, b, t) {
  const delta = normalizeAngle(b - a)
  return normalizeAngle(a + delta * t)
}

// Where the travel lines of the two poses meet (the turn corner), or null.
function cornerPoint(from, to) {
  const u = travelVectorForYaw(from.yaw)
  const w = travelVectorForYaw(to.yaw)
  const den = u.x * w.y - u.y * w.x
  if (Math.abs(den) < 1e-6) return null
  const dx = to.x - from.x
  const dy = to.y - from.y
  const t = (dx * w.y - dy * w.x) / den // distance along u from `from`
  const s = (dx * u.y - dy * u.x) / den // distance along w before `to` (negative)
  const chord = Math.hypot(dx, dy)
  if (t < -1e-6 || s > 1e-6 || t > chord * 2 + 1 || -s > chord * 2 + 1) return null
  return { x: from.x + u.x * t, y: from.y + u.y * t }
}

export function evaluatePose(entry, nowMs) {
  const t = clamp01((nowMs - entry.acceptedAt) / entry.durationMs)
  const { from, to } = entry
  if (t <= 0) return { ...from }
  if (t >= 1) return { ...to }

  const turning = Math.abs(normalizeAngle(to.yaw - from.yaw)) > TURN_YAW
  const c = turning ? cornerPoint(from, to) : null
  if (c) {
    // Quadratic Bezier through the corner: exact endpoints, stays inside the
    // triangle formed by the two poses and the corner.
    const a = (1 - t) * (1 - t)
    const b = 2 * (1 - t) * t
    const d = t * t
    const x = a * from.x + b * c.x + d * to.x
    const y = a * from.y + b * c.y + d * to.y
    const tx = 2 * (1 - t) * (c.x - from.x) + 2 * t * (to.x - c.x)
    const ty = 2 * (1 - t) * (c.y - from.y) + 2 * t * (to.y - c.y)
    const yaw = Math.hypot(tx, ty) > 1e-6
      ? normalizeAngle(Math.atan2(-tx, -ty))
      : shortestAngleLerp(from.yaw, to.yaw, t)
    return { x, y, yaw }
  }

  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    yaw: shortestAngleLerp(from.yaw, to.yaw, t),
  }
}
