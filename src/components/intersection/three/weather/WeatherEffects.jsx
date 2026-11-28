import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { RAIN_VOLUME, initRain, rainCount, stepRain } from './weatherDescriptors.js'

// Procedural rain streaks. Each drop is a short line segment whose top is
// advanced every frame and wrapped inside a fixed volume. Visual only.

export default function WeatherEffects({ look, quality }) {
  const count = rainCount(quality.key)
  const rain = useMemo(() => {
    const drops = initRain(count)
    const positions = new Float32Array(count * 6)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const material = new THREE.LineBasicMaterial({ color: '#c8d8ea', transparent: true, opacity: 0.45, depthWrite: false })
    const lines = new THREE.LineSegments(geometry, material)
    lines.frustumCulled = false
    return { drops, positions, geometry, material, lines }
  }, [count])

  useEffect(
    () => () => {
      rain.geometry.dispose()
      rain.material.dispose()
    },
    [rain],
  )

  useFrame((_, delta) => {
    if (!look.rain) return
    stepRain(rain.drops, delta)
    const { drops, positions } = rain
    const len = RAIN_VOLUME.dropLength
    for (let i = 0; i < count; i++) {
      const x = drops[i * 3]
      const y = drops[i * 3 + 1]
      const z = drops[i * 3 + 2]
      const o = i * 6
      positions[o] = x
      positions[o + 1] = y
      positions[o + 2] = z
      positions[o + 3] = x - 2
      positions[o + 4] = y - len
      positions[o + 5] = z - 1
    }
    rain.geometry.attributes.position.needsUpdate = true
  })

  if (!look.rain) return null
  return <primitive object={rain.lines} dispose={null} />
}
