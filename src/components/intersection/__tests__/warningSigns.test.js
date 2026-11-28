// Roadside caution signs: placement, flashing, and the 2D drawing.

import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { C, HALF_ROAD, HEADING } from '../../../utils/geometry.js'
import { WEATHER } from '../../../utils/constants.js'
import { WARNING_SIGN, flashOn, warningSignPositions } from '../warningSigns.js'
import { drawSignals, drawWarningSigns } from '../drawScene.js'
import { CAMERA, fitOrthographic } from '../three/cameraFit.js'
import { worldToScene } from '../three/sceneGeometry.js'
import { hotspotBounds } from '../three/hotspots/hotspotDescriptors.js'

function recorder() {
  const ops = []
  const ctx = new Proxy(
    { ops },
    {
      get(t, k) {
        if (k in t) return t[k]
        return (...args) => ops.push({ k, args, fill: t.fillStyle })
      },
      set(t, k, v) {
        t[k] = v
        return true
      },
    },
  )
  return { ctx, ops }
}

describe('caution warning signs', () => {
  it('places one sign per approach on the driver\'s right, off the roadway and upstream of the hotspot', () => {
    const signs = warningSignPositions()
    expect(signs.map((s) => s.dir).sort()).toEqual(['east', 'north', 'south', 'west'])
    for (const s of signs) {
      const f = HEADING[s.dir]
      const along = (s.x - C) * f.x + (s.y - C) * f.y
      const right = (s.x - C) * -f.y + (s.y - C) * f.x
      expect(along).toBeCloseTo(-WARNING_SIGN.upstream, 9) // before the intersection
      expect(right).toBeGreaterThan(HALF_ROAD) // beside the road, not on it
      const b = hotspotBounds(s.dir)
      const inside = s.x >= b.x0 && s.x <= b.x1 && s.y >= b.y0 && s.y <= b.y1
      expect(inside).toBe(false)
    }
  })

  it('stays inside the fixed camera view', () => {
    const f = fitOrthographic(640, 640)
    const cam = new THREE.OrthographicCamera(f.left, f.right, f.top, f.bottom, CAMERA.near, CAMERA.far)
    cam.position.set(...CAMERA.position)
    cam.lookAt(...CAMERA.target)
    cam.updateMatrixWorld()
    for (const s of warningSignPositions()) {
      for (const y of [0, 70]) {
        const p = new THREE.Vector3(...worldToScene(s, y)).project(cam)
        expect(Math.abs(p.x)).toBeLessThan(1)
        expect(Math.abs(p.y)).toBeLessThan(1)
      }
    }
  })

  it('flashes once per second', () => {
    expect(flashOn(0)).toBe(true)
    expect(flashOn(499)).toBe(true)
    expect(flashOn(500)).toBe(false)
    expect(flashOn(1000)).toBe(true)
  })

  it('draws the 2D signs only in adverse weather', () => {
    const clear = recorder()
    drawWarningSigns(clear.ctx, WEATHER.clear.advisory, 0)
    expect(clear.ops).toHaveLength(0)
    const fog = recorder()
    drawWarningSigns(fog.ctx, WEATHER.fog.advisory, 0)
    expect(fog.ops.filter((o) => o.k === 'fillText' && o.args[0] === '!')).toHaveLength(4)
  })

  it('blinks the 2D red lamps during signal failure', () => {
    const lights = { north: 'flashRed', south: 'flashRed', east: 'flashRed', west: 'flashRed' }
    const redFills = (t) => {
      const r = recorder()
      drawSignals(r.ctx, lights, t)
      return r.ops.filter((o) => o.k === 'fill' && o.fill === '#ff4d4d').length
    }
    expect(redFills(0)).toBeGreaterThan(0)
    expect(redFills(600)).toBe(0)
  })
})
