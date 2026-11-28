import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useSharedResources } from './resources.js'
import { generateEnvironment } from './sceneEnvironment.js'
import { worldToScene } from './sceneGeometry.js'

// Low-poly surroundings: trees, shrubs, benches and simple buildings, placed
// deterministically by sceneEnvironment.js. Each kind is one instanced mesh.

function Instances({ items, geometry, place, castShadow }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    const p = new THREE.Vector3()
    const color = new THREE.Color()
    items.forEach((item, i) => {
      const { position, scale, yaw = 0, color: hex } = place(item)
      p.set(...position)
      s.set(...scale)
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      m.compose(p, q, s)
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, color.set(hex))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [items, place])
  if (items.length === 0) return null
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, items.length]} dispose={null} castShadow={castShadow} receiveShadow>
      <meshStandardMaterial roughness={0.9} />
    </instancedMesh>
  )
}

const placeTrunk = (t) => {
  const [x, , z] = worldToScene(t)
  return { position: [x, t.height * 0.3, z], scale: [1.6, t.height * 0.6, 1.6], color: '#5b4330' }
}
const placeCrown = (t) => {
  const [x, , z] = worldToScene(t)
  return { position: [x, t.height * 0.72, z], scale: [t.radius, t.height * 0.42, t.radius], color: t.color }
}
const placeShrub = (s) => {
  const [x, , z] = worldToScene(s)
  return { position: [x, s.height * 0.4, z], scale: [s.radius, s.height * 0.6, s.radius], color: s.color }
}
const placeBuilding = (b) => {
  const [x, , z] = worldToScene(b)
  return { position: [x, b.height / 2, z], scale: [b.width, b.height, b.depth], color: b.color }
}
const placeBench = (b) => {
  const [x, , z] = worldToScene(b)
  return { position: [x, 2, z], scale: [10, 2, 3.5], yaw: b.yaw, color: b.color }
}

export default function Environment({ quality, castShadow }) {
  const { geometries } = useSharedResources()
  const items = useMemo(() => generateEnvironment(quality.key), [quality.key])
  const byKind = useMemo(() => {
    const groups = { tree: [], shrub: [], building: [], bench: [] }
    for (const item of items) groups[item.kind].push(item)
    return groups
  }, [items])

  return (
    <group>
      <Instances items={byKind.building} geometry={geometries.box} place={placeBuilding} castShadow={castShadow} />
      <Instances items={byKind.tree} geometry={geometries.cylinder} place={placeTrunk} castShadow={castShadow} />
      <Instances items={byKind.tree} geometry={geometries.crown} place={placeCrown} castShadow={castShadow} />
      <Instances items={byKind.shrub} geometry={geometries.sphere} place={placeShrub} castShadow={false} />
      <Instances items={byKind.bench} geometry={geometries.box} place={placeBench} castShadow={false} />
    </group>
  )
}
