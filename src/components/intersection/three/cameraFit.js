// Fixed elevated camera and responsive frustum fit.
//
// The camera never moves. It looks down at the intersection from the
// south-east at about 50 degrees of elevation. On resize, only the
// orthographic frustum changes so the padded scene always fits the viewport.

import { C } from '../../../utils/geometry.js'

export const CAMERA = Object.freeze({
  position: Object.freeze([430, 720, 430]),
  target: Object.freeze([0, 0, 0]),
  up: Object.freeze([0, 1, 0]),
  near: 1,
  far: 4000,
})

// What must stay visible: the intersection, all four approaches with their
// hotspots and queues, and the signal tops. Fitting this square (rather than
// the whole 700-unit world) frames the roads tightly; in the angled view the
// approach roads still run out past the frame edges, where vehicles spawn
// and leave.
const HALF_EXTENT = C * 0.5
export const SCENE_BOUNDS = Object.freeze({
  min: Object.freeze([-HALF_EXTENT, 0, -HALF_EXTENT]),
  max: Object.freeze([HALF_EXTENT, 70, HALF_EXTENT]),
})
const MARGIN = 1.03

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2])
  return [a[0] / l, a[1] / l, a[2] / l]
}

// Camera right and up axes in world space.
export function cameraBasis(camera = CAMERA) {
  const forward = norm(sub(camera.target, camera.position))
  const right = norm(cross(forward, camera.up))
  const up = cross(right, forward)
  return { forward, right, up }
}

export function boundsCorners(bounds = SCENE_BOUNDS) {
  const corners = []
  for (const x of [bounds.min[0], bounds.max[0]]) {
    for (const y of [bounds.min[1], bounds.max[1]]) {
      for (const z of [bounds.min[2], bounds.max[2]]) corners.push([x, y, z])
    }
  }
  return corners
}

// Orthographic frustum (camera-space left/right/top/bottom) that contains
// every bounds corner for a viewport of the given CSS size.
export function fitOrthographic(width, height, camera = CAMERA, bounds = SCENE_BOUNDS) {
  const w = Number.isFinite(width) && width > 0 ? width : 1
  const h = Number.isFinite(height) && height > 0 ? height : 1
  const aspect = w / h
  const { right, up } = cameraBasis(camera)

  let minR = Infinity
  let maxR = -Infinity
  let minU = Infinity
  let maxU = -Infinity
  for (const corner of boundsCorners(bounds)) {
    const rel = sub(corner, camera.position)
    const r = dot(rel, right)
    const u = dot(rel, up)
    minR = Math.min(minR, r)
    maxR = Math.max(maxR, r)
    minU = Math.min(minU, u)
    maxU = Math.max(maxU, u)
  }

  const cx = (minR + maxR) / 2
  const cy = (minU + maxU) / 2
  let spanX = (maxR - minR) * MARGIN
  let spanY = (maxU - minU) * MARGIN
  if (spanX / spanY < aspect) spanX = spanY * aspect
  else spanY = spanX / aspect

  return {
    left: cx - spanX / 2,
    right: cx + spanX / 2,
    top: cy + spanY / 2,
    bottom: cy - spanY / 2,
  }
}
