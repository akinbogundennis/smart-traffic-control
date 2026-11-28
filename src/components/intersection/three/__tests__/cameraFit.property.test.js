// Feature: realistic-intersection-visualization, Property 2: Responsive Camera Containment
// Validates: Requirements 4.1, 4.4, 4.5, 4.6

import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createRng } from '../../../../utils/rng.js'
import { CAMERA, SCENE_BOUNDS, boundsCorners, fitOrthographic } from '../cameraFit.js'
import { CROSSWALK, worldToScene } from '../sceneGeometry.js'
import { hotspotBounds } from '../hotspots/hotspotDescriptors.js'

function makeCamera(width, height) {
  const f = fitOrthographic(width, height)
  const cam = new THREE.OrthographicCamera(f.left, f.right, f.top, f.bottom, CAMERA.near, CAMERA.far)
  cam.position.set(...CAMERA.position)
  cam.up.set(...CAMERA.up)
  cam.lookAt(...CAMERA.target)
  cam.updateMatrixWorld()
  cam.updateProjectionMatrix()
  return cam
}

function expectInside(cam, point) {
  const p = new THREE.Vector3(...point).project(cam)
  expect(Math.abs(p.x)).toBeLessThanOrEqual(1 + 1e-9)
  expect(Math.abs(p.y)).toBeLessThanOrEqual(1 + 1e-9)
  expect(p.z).toBeGreaterThan(-1)
  expect(p.z).toBeLessThan(1)
}

describe('Property 2: Responsive Camera Containment', () => {
  const fixed = [
    [320, 320],
    [640, 640],
    [1500, 1500],
    [320, 640],
    [1500, 600],
  ]
  const rng = createRng('p2-viewports')
  const generated = Array.from({ length: 120 }, () => [rng.float(120, 2400), rng.float(120, 2400)])

  it.each([...fixed, ...generated])('keeps the padded scene inside a %d x %d viewport', (w, h) => {
    const cam = makeCamera(w, h)
    for (const corner of boundsCorners()) expectInside(cam, corner)
  })

  it.each([
    [320, 320],
    [640, 640],
    [1500, 600],
  ])('keeps crosswalks, stop lines, hotspots and the conflict area visible at %d x %d', (w, h) => {
    const cam = makeCamera(w, h)
    const d = CROSSWALK.outer
    for (const [x, z] of [[d, 0], [-d, 0], [0, d], [0, -d], [60, 60], [-60, -60], [60, -60], [-60, 60]]) {
      expectInside(cam, [x, 0, z])
    }
    for (const dir of ['north', 'south', 'east', 'west']) {
      const b = hotspotBounds(dir)
      for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) {
        expectInside(cam, worldToScene({ x, y }))
      }
    }
  })

  it('never changes the fixed camera pose or orientation', () => {
    const before = JSON.stringify(CAMERA)
    for (const [w, h] of fixed) fitOrthographic(w, h)
    expect(JSON.stringify(CAMERA)).toBe(before)
    expect(Object.isFrozen(CAMERA)).toBe(true)
    expect(Object.isFrozen(SCENE_BOUNDS)).toBe(true)
  })

  it('matches the viewport aspect so the scene is not stretched', () => {
    for (const [w, h] of [...fixed, ...generated.slice(0, 20)]) {
      const f = fitOrthographic(w, h)
      expect((f.right - f.left) / (f.top - f.bottom)).toBeCloseTo(w / h, 9)
    }
  })

  it('survives zero or invalid sizes without producing NaN', () => {
    for (const [w, h] of [[0, 0], [NaN, 400], [-5, 300]]) {
      const f = fitOrthographic(w, h)
      for (const v of Object.values(f)) expect(Number.isFinite(v)).toBe(true)
    }
  })
})
