import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useSharedResources } from '../resources.js'
import { ELEVATION, worldToScene } from '../sceneGeometry.js'
import { HOTSPOT_STYLE, hotspotDescriptors } from './hotspotDescriptors.js'

// Translucent sensor zones with a dashed border and a small label. Overlays
// do not write depth and render after the road, so they never hide vehicles.

const LABEL_W = 128
const LABEL_H = 32

function drawLabel(canvas, text, color) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, LABEL_W, LABEL_H)
  ctx.fillStyle = 'rgba(8,12,18,0.72)'
  ctx.fillRect(0, 4, LABEL_W, LABEL_H - 8)
  ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(text, LABEL_W / 2, LABEL_H / 2 + 1)
}

function Label({ text, color, position }) {
  const label = useMemo(() => {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = LABEL_W
    canvas.height = LABEL_H
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false })
    return { canvas, texture, material }
  }, [])

  // Redraw only when the text or colour changes, not every frame.
  useEffect(() => {
    if (!label) return
    drawLabel(label.canvas, text, color)
    label.texture.needsUpdate = true
  }, [label, text, color])

  useEffect(
    () => () => {
      label?.texture.dispose()
      label?.material.dispose()
    },
    [label],
  )

  if (!label) return null
  return <sprite material={label.material} position={position} scale={[64, 16, 1]} renderOrder={20} dispose={null} />
}

function Border({ bounds, color }) {
  const geometry = useMemo(() => {
    const y = ELEVATION.hotspot + 0.05
    const corners = [
      [bounds.x0, bounds.y0],
      [bounds.x1, bounds.y0],
      [bounds.x1, bounds.y1],
      [bounds.x0, bounds.y1],
    ].map(([x, wy]) => worldToScene({ x, y: wy }, y))
    const pts = []
    for (let i = 0; i < 4; i++) pts.push(...corners[i], ...corners[(i + 1) % 4])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [bounds])
  const lines = useMemo(() => {
    const l = new THREE.LineSegments(geometry, new THREE.LineDashedMaterial({ dashSize: 5, gapSize: 4, transparent: true, opacity: 0.85 }))
    l.computeLineDistances()
    l.renderOrder = 11
    return l
  }, [geometry])
  useEffect(() => {
    lines.material.color.set(color)
  }, [lines, color])
  useEffect(
    () => () => {
      geometry.dispose()
      lines.material.dispose()
    },
    [geometry, lines],
  )
  return <primitive object={lines} dispose={null} />
}

function Zone({ zone, fills, box }) {
  const { bounds } = zone
  const [x, , z] = worldToScene({ x: (bounds.x0 + bounds.x1) / 2, y: (bounds.y0 + bounds.y1) / 2 }, 0)
  // Label just upstream of the far end of the zone.
  const far = {
    north: { x: (bounds.x0 + bounds.x1) / 2, y: bounds.y0 - 10 },
    south: { x: (bounds.x0 + bounds.x1) / 2, y: bounds.y1 + 10 },
    west: { x: bounds.x0 - 10, y: (bounds.y0 + bounds.y1) / 2 },
    east: { x: bounds.x1 + 10, y: (bounds.y0 + bounds.y1) / 2 },
  }[zone.dir]
  return (
    <group>
      <mesh
        geometry={box}
        material={fills[zone.state]}
        position={[x, ELEVATION.hotspot, z]}
        scale={[bounds.x1 - bounds.x0, 0.1, bounds.y1 - bounds.y0]}
        renderOrder={10}
        dispose={null}
      />
      <Border bounds={bounds} color={zone.style.color} />
      <Label text={zone.label} color={zone.style.label} position={worldToScene(far, 14)} />
    </group>
  )
}

export default function HotspotOverlays({ readings, visible }) {
  const { geometries } = useSharedResources()
  const fills = useMemo(() => {
    const m = {}
    for (const [state, style] of Object.entries(HOTSPOT_STYLE)) {
      m[state] = new THREE.MeshBasicMaterial({ color: style.color, transparent: true, opacity: style.opacity, depthWrite: false })
    }
    return m
  }, [])
  useEffect(() => () => Object.values(fills).forEach((m) => m.dispose()), [fills])

  const zones = useMemo(() => hotspotDescriptors(readings, visible), [readings, visible])
  return zones.map((zone) => <Zone key={zone.dir} zone={zone} fills={fills} box={geometries.box} />)
}
