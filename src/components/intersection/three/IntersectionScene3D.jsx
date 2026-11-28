import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import SceneContents from './SceneContents.jsx'
import { ResourcesContext, createSharedResources } from './resources.js'
import { QUALITY, downgradeTier, readCapabilities, selectQualityTier } from './quality.js'
import { CAMERA } from './cameraFit.js'

// The lazily loaded 3D renderer. It is only imported by IntersectionCanvas,
// so `three` and `@react-three/fiber` stay out of the initial bundle.
//
// Quality can only step down. A tier change remounts the Canvas, because
// antialiasing and shadow settings are fixed when a WebGL context is created.

export default function IntersectionScene3D({ snap, showSensors, onContextLost }) {
  const [tierKey, setTierKey] = useState(() => selectQualityTier(readCapabilities()))
  const quality = QUALITY[tierKey]

  const resources = useMemo(() => createSharedResources(), [])
  useEffect(() => () => resources.dispose(), [resources])

  const onSlow = useCallback(() => setTierKey((k) => downgradeTier(k)), [])

  // Context-loss listeners live on the actual WebGL canvas element.
  const cleanupRef = useRef(null)
  const onCreated = useCallback(
    ({ gl }) => {
      cleanupRef.current?.()
      const canvas = gl.domElement
      const lost = (e) => {
        e.preventDefault()
        onContextLost?.()
      }
      canvas.addEventListener('webglcontextlost', lost, false)
      cleanupRef.current = () => canvas.removeEventListener('webglcontextlost', lost, false)
    },
    [onContextLost],
  )
  useEffect(() => () => cleanupRef.current?.(), [])

  return (
    <Canvas
      key={tierKey}
      orthographic
      camera={{ position: CAMERA.position, near: CAMERA.near, far: CAMERA.far, zoom: 1 }}
      dpr={[1, quality.maxDpr]}
      shadows={quality.shadowMapSize > 0 ? { type: THREE.PCFShadowMap } : false}
      gl={{ antialias: quality.antialias, alpha: false, powerPreference: 'high-performance' }}
      onCreated={onCreated}
    >
      {/* React context does not cross the R3F reconciler boundary, so provide it inside. */}
      <ResourcesContext.Provider value={resources}>
        <SceneContents snap={snap} showSensors={showSensors} quality={quality} onSlow={onSlow} />
      </ResourcesContext.Provider>
    </Canvas>
  )
}
