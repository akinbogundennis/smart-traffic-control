import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useSharedResources } from '../resources.js'
import { vehicleParts } from './vehicleDescriptor.js'
import { worldToScene } from '../sceneGeometry.js'

// One procedural vehicle. Geometry is shared; materials belong to this
// vehicle so its colour and edge opacity can change independently. The fleet
// moves it every frame through the handle it registers, never via React state.

const FLASH_HZ = 4 // red/blue swaps per second (requirement: at least 2)

function createMaterials(descriptor) {
  const std = (params) => new THREE.MeshStandardMaterial({ transparent: true, ...params })
  return {
    body: std({ color: descriptor.color, roughness: 0.45, metalness: 0.35 }),
    cargo: std({ color: '#e4e6e8', roughness: 0.7 }),
    glass: std({ color: '#1b2430', roughness: 0.15, metalness: 0.6 }),
    tire: std({ color: '#121417', roughness: 0.95 }),
    stripe: std({ color: '#d93a2f', roughness: 0.6 }),
    headlight: std({ color: '#fff4cf', emissive: '#fff1c2', emissiveIntensity: 0.8 }),
    taillight: std({ color: '#8b1a1a', emissive: '#ff2a2a', emissiveIntensity: 0.6 }),
    flashRed: std({ color: '#5a0f0f', emissive: '#ff2b2b', emissiveIntensity: 0 }),
    flashBlue: std({ color: '#0f1f5a', emissive: '#2b6bff', emissiveIntensity: 0 }),
  }
}

export function applyFlash(materials, timeSec) {
  const phase = Math.floor(timeSec * FLASH_HZ) % 2 === 0
  materials.flashRed.emissiveIntensity = phase ? 2.4 : 0.1
  materials.flashBlue.emissiveIntensity = phase ? 0.1 : 2.4
}

export default function VehicleMesh({ descriptor, register, initialPose, initialOpacity }) {
  const { geometries } = useSharedResources()
  const groupRef = useRef(null)
  const parts = useMemo(() => vehicleParts(descriptor), [descriptor.type, descriptor.width, descriptor.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const materials = useMemo(() => createMaterials(descriptor), [descriptor.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const materialList = useMemo(() => Object.values(materials), [materials])

  // Body colour follows the snapshot.
  useEffect(() => {
    materials.body.color.set(descriptor.color)
  }, [materials, descriptor.color])

  useEffect(() => () => materialList.forEach((m) => m.dispose()), [materialList])

  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group) return
    let lastOpacity = -1
    const handle = {
      apply(pose, opacity, timeSec) {
        const [sx, , sz] = worldToScene(pose)
        group.position.set(sx, 0, sz)
        group.rotation.y = pose.yaw
        group.visible = opacity > 0.001
        if (opacity !== lastOpacity) {
          for (const m of materialList) {
            m.opacity = opacity
            m.depthWrite = opacity > 0.98
          }
          lastOpacity = opacity
        }
        if (descriptor.emergency) applyFlash(materials, timeSec)
      },
    }
    // Place it immediately so it never flashes at the origin.
    handle.apply(initialPose, initialOpacity, 0)
    register(descriptor.id, handle)
    return () => register(descriptor.id, null)
  }, [descriptor.id]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <group ref={groupRef}>
      {parts.map((part, i) => {
        const geometry = part.shape === 'cylinder' ? geometries.cylinder : geometries.box
        const scale =
          part.shape === 'cylinder' ? [part.size[0], part.size[1], part.size[2]] : part.size
        return (
          <mesh
            key={i}
            geometry={geometry}
            material={materials[part.material]}
            position={part.position}
            rotation={part.rotation ?? [0, 0, 0]}
            scale={scale}
            castShadow={part.name === 'body' || part.name === 'cab' || part.name === 'cargo'}
            dispose={null}
          />
        )
      })}
    </group>
  )
}
