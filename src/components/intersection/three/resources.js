// Scene-owned shared GPU resources.
//
// Unit geometries and shared materials are created once per 3D scene and
// disposed exactly once when the scene unmounts. Meshes that use them set
// `dispose={null}` so React Three Fiber never disposes a shared object early.

import { createContext, useContext } from 'react'
import * as THREE from 'three'

export function createSharedResources() {
  const owned = new Set()
  const track = (obj) => {
    owned.add(obj)
    return obj
  }

  const geometries = {
    box: track(new THREE.BoxGeometry(1, 1, 1)),
    // Unit cylinder (radius 1, height 1) and sphere (radius 1).
    cylinder: track(new THREE.CylinderGeometry(1, 1, 1, 14)),
    sphere: track(new THREE.SphereGeometry(1, 14, 10)),
    crown: track(new THREE.IcosahedronGeometry(1, 1)),
  }

  const lens = (hex, on) =>
    track(new THREE.MeshBasicMaterial({ color: on ? hex : new THREE.Color(hex).multiplyScalar(0.18), toneMapped: !on }))

  const materials = {
    tire: track(new THREE.MeshStandardMaterial({ color: '#15181c', roughness: 0.9 })),
    pole: track(new THREE.MeshStandardMaterial({ color: '#5a6069', roughness: 0.6, metalness: 0.5 })),
    housing: track(new THREE.MeshStandardMaterial({ color: '#d9a81e', roughness: 0.55 })),
    backplate: track(new THREE.MeshStandardMaterial({ color: '#101317', roughness: 0.8 })),
    visor: track(new THREE.MeshStandardMaterial({ color: '#c39616', roughness: 0.6 })),
    lens: {
      red: { on: lens('#ff3b30', true), off: lens('#ff3b30', false) },
      yellow: { on: lens('#ffcc00', true), off: lens('#ffcc00', false) },
      green: { on: lens('#2ee06a', true), off: lens('#2ee06a', false) },
    },
  }

  // dispose() frees the GPU copies of every owned object. It is safe to call
  // more than once: React 18 Strict Mode runs effect cleanups twice in
  // development, and Three.js re-uploads an object if it is drawn again.
  let disposeCount = 0
  return {
    geometries,
    materials,
    track,
    get disposeCount() {
      return disposeCount
    },
    size() {
      return owned.size
    },
    dispose() {
      disposeCount += 1
      for (const obj of owned) obj.dispose?.()
    },
  }
}

export const ResourcesContext = createContext(null)

export function useSharedResources() {
  const r = useContext(ResourcesContext)
  if (!r) throw new Error('useSharedResources must be used inside the 3D scene')
  return r
}
