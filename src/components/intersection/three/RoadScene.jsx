import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { C, WORLD } from '../../../utils/geometry.js'
import { useSharedResources } from './resources.js'
import {
  ELEVATION,
  arrowDescriptors,
  asphaltRects,
  markingRects,
  sidewalkRects,
  worldToScene,
} from './sceneGeometry.js'

// Static road surfaces, markings, sidewalks and curbs. Everything comes from
// the plain descriptors in sceneGeometry.js. Repeated rectangles are drawn as
// one instanced mesh per material to keep draw calls low.

const hash = (x, z) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

function useDisposable(factory, deps) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps)
  useEffect(() => () => value?.dispose?.(), [value])
  return value
}

// A flat subdivided plane with deterministic colour speckle (no texture).
function speckledPlane(width, depth, segments, base, variation, tint = () => 1) {
  const segX = Math.max(1, Math.round((segments * width) / WORLD))
  const segZ = Math.max(1, Math.round((segments * depth) / WORLD))
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color(base)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const k = (1 - variation / 2 + hash(x, z) * variation) * tint(x, z)
    colors[i * 3] = c.r * k
    colors[i * 3 + 1] = c.g * k
    colors[i * 3 + 2] = c.b * k
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geo
}

function Ground({ segments }) {
  // Grass that darkens past the world edge, so the area where vehicles
  // spawn and leave reads as distant verge rather than road.
  const geo = useDisposable(
    () =>
      speckledPlane(1900, 1900, segments * 2, '#4f7a3f', 0.22, (x, z) => {
        const out = Math.max(Math.abs(x), Math.abs(z)) - C
        return out <= 0 ? 1 : Math.max(0.55, 1 - out / 500)
      }),
    [segments],
  )
  return (
    <mesh geometry={geo} position={[0, ELEVATION.ground, 0]} receiveShadow>
      <meshStandardMaterial vertexColors roughness={1} />
    </mesh>
  )
}

function Asphalt({ segments, look }) {
  const geos = useMemo(
    () =>
      asphaltRects().map((r) => ({
        r,
        geo: speckledPlane(r.x1 - r.x0, r.y1 - r.y0, segments, '#ffffff', 0.16),
      })),
    [segments],
  )
  useEffect(() => () => geos.forEach(({ geo }) => geo.dispose()), [geos])
  return geos.map(({ r, geo }, i) => {
    const [x, , z] = worldToScene({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 })
    return (
      <mesh key={i} geometry={geo} position={[x, ELEVATION.asphalt, z]} receiveShadow>
        <meshStandardMaterial
          vertexColors
          color={look.asphalt.color}
          roughness={look.asphalt.roughness}
          metalness={look.rain ? 0.15 : 0}
        />
      </mesh>
    )
  })
}

// Draws many world-space rectangles as instances of one unit box.
function InstancedRects({ rects, elevation, height, color, roughness = 0.8, castShadow = false }) {
  const { geometries } = useSharedResources()
  const ref = useRef(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const m = new THREE.Matrix4()
    rects.forEach((r, i) => {
      const [x, , z] = worldToScene({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 })
      m.makeScale(r.x1 - r.x0, height, r.y1 - r.y0)
      m.setPosition(x, elevation + height / 2, z)
      mesh.setMatrixAt(i, m)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [rects, elevation, height])
  return (
    <instancedMesh
      ref={ref}
      args={[geometries.box, undefined, rects.length]}
      dispose={null}
      castShadow={castShadow}
      receiveShadow
    >
      <meshStandardMaterial color={color} roughness={roughness} />
    </instancedMesh>
  )
}

function LaneArrows() {
  const geo = useDisposable(() => {
    const shapes = []
    for (const a of arrowDescriptors()) {
      for (const outline of [a.shaft, a.branch]) {
        const pts = outline.map((p) => {
          const [x, , z] = worldToScene(p)
          return new THREE.Vector2(x, z)
        })
        shapes.push(new THREE.Shape(pts))
      }
    }
    const g = new THREE.ShapeGeometry(shapes)
    g.rotateX(Math.PI / 2) // shape (x, y) -> scene (x, 0, z)
    return g
  }, [])
  return (
    <mesh geometry={geo} position={[0, ELEVATION.arrow, 0]} receiveShadow>
      <meshStandardMaterial color="#e9edf1" roughness={0.7} side={THREE.DoubleSide} />
    </mesh>
  )
}

export default function RoadScene({ quality, look }) {
  const markings = useMemo(() => markingRects(), [])
  const sidewalks = useMemo(() => sidewalkRects(), [])
  return (
    <group>
      <Ground segments={quality.asphaltSegments} />
      <Asphalt segments={quality.asphaltSegments} look={look} />
      <InstancedRects rects={markings.white} elevation={ELEVATION.marking} height={0.1} color="#e9edf1" roughness={0.7} />
      <InstancedRects rects={markings.yellow} elevation={ELEVATION.marking} height={0.1} color="#e2b52b" roughness={0.7} />
      <LaneArrows />
      <InstancedRects rects={sidewalks.walks} elevation={0} height={ELEVATION.sidewalk} color="#a9aaa4" roughness={0.95} castShadow={false} />
      <InstancedRects rects={sidewalks.curbs} elevation={0} height={ELEVATION.sidewalk + 0.4} color="#d2d3cd" roughness={0.9} />
    </group>
  )
}
