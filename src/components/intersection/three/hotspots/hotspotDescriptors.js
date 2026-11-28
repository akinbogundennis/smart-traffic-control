// Visual hotspot zones for the 3D scene.
//
// The bounds are computed here independently of the logical `inHotspot`
// check, from the same shared constants, so tests can prove the two agree:
// each zone covers its approach's inbound half and runs exactly
// HOTSPOT.length upstream from the stop line.

import { C, STOP_LINE } from '../../../../utils/geometry.js'
import { HOTSPOT } from '../../../../utils/constants.js'
import { APPROACHES, inboundSpan } from '../sceneGeometry.js'

export const HOTSPOT_STYLE = Object.freeze({
  idle: Object.freeze({ color: '#5bb8ff', opacity: 0.14, label: '#bfe0ff' }),
  occupied: Object.freeze({ color: '#3ddcc8', opacity: 0.24, label: '#bfe0ff' }),
  request: Object.freeze({ color: '#ffd23f', opacity: 0.34, label: '#ffd23f' }),
})

export function hotspotBounds(dir) {
  const [a, b] = inboundSpan(dir)
  const len = HOTSPOT.length
  switch (dir) {
    case 'north':
      return { x0: a, x1: b, y0: C - STOP_LINE - len, y1: C - STOP_LINE }
    case 'south':
      return { x0: a, x1: b, y0: C + STOP_LINE, y1: C + STOP_LINE + len }
    case 'west':
      return { x0: C - STOP_LINE - len, x1: C - STOP_LINE, y0: a, y1: b }
    case 'east':
      return { x0: C + STOP_LINE, x1: C + STOP_LINE + len, y0: a, y1: b }
    default:
      throw new Error(`unknown approach ${dir}`)
  }
}

export function hotspotState(reading) {
  const count = reading?.hotspotCount ?? 0
  const stopped = reading?.hotspotStopped ?? 0
  const dwell = reading?.hotspotDwell ?? 0
  if (stopped > 0 && dwell >= HOTSPOT.minDwell) return 'request'
  if (count > 0) return 'occupied'
  return 'idle'
}

export function hotspotLabel(dir, reading) {
  const waiting = (reading?.hotspotStopped ?? 0) > 0
  const tag = `${dir[0].toUpperCase()} hotspot`
  return waiting ? `${tag} ${(reading?.hotspotDwell ?? 0).toFixed(1)}s` : `${tag} ${reading?.hotspotCount ?? 0}`
}

// No zones at all while hidden; otherwise one per approach.
export function hotspotDescriptors(readings, visible) {
  if (!visible || !readings) return []
  return APPROACHES.map((dir) => {
    const state = hotspotState(readings[dir])
    return {
      dir,
      bounds: hotspotBounds(dir),
      state,
      style: HOTSPOT_STYLE[state],
      label: hotspotLabel(dir, readings[dir]),
    }
  })
}
