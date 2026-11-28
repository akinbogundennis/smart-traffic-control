import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useSharedResources } from '../resources.js'
import { worldToScene } from '../sceneGeometry.js'
import { flashOn, warningSignPositions } from '../../warningSigns.js'

// Amber "proceed with caution" signs on every approach, shown in rain or fog.
// Each is a post with a diamond warning face and two beacons that flash
// alternately. The face is a camera-facing sprite so it stays readable from
// the fixed elevated camera on all four approaches.

const POST_HEIGHT = 34
const FACE_SIZE = 30

function drawFace(canvas, text) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const n = canvas.width
  const h = n / 2
  ctx.clearRect(0, 0, n, n)
  ctx.beginPath()
  ctx.moveTo(h, 4)
  ctx.lineTo(n - 4, h)
  ctx.lineTo(h, n - 4)
  ctx.lineTo(4, h)
  ctx.closePath()
  ctx.fillStyle = '#f2b51d'
  ctx.fill()
  ctx.lineWidth = 8
  ctx.strokeStyle = '#141414'
  ctx.stroke()
  ctx.fillStyle = '#141414'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 30px system-ui, sans-serif'
  ctx.fillText('CAUTION', h, h - 18)
  ctx.font = 'bold 19px system-ui, sans-serif'
  const words = text.split(' ')
  if (words.length > 1) {
    ctx.fillText(words[0], h, h + 10)
    ctx.fillText(words.slice(1).join(' '), h, h + 32)
  } else {
    ctx.fillText(text, h, h + 18)
  }
}

function useSignMaterials(text) {
  const mats = useMemo(() => {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 192
    drawFace(canvas, text)
    const faceTex = new THREE.CanvasTexture(canvas)
    faceTex.colorSpace = THREE.SRGBColorSpace
    const face = new THREE.SpriteMaterial({ map: faceTex, transparent: true })

    const g = document.createElement('canvas')
    g.width = 64
    g.height = 64
    const gc = g.getContext('2d')
    const grad = gc.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.4, 'rgba(255,255,255,0.6)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    gc.fillStyle = grad
    gc.fillRect(0, 0, 64, 64)
    const glowTex = new THREE.CanvasTexture(g)
    const beacon = () =>
      new THREE.SpriteMaterial({
        map: glowTex,
        color: '#ffc21f',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    return { faceTex, face, glowTex, left: beacon(), right: beacon() }
  }, [text])

  useEffect(
    () => () => {
      if (!mats) return
      for (const m of [mats.face, mats.left, mats.right]) m.dispose()
      mats.faceTex.dispose()
      mats.glowTex.dispose()
    },
    [mats],
  )
  return mats
}

export default function WarningSigns({ advisory }) {
  const { geometries, materials } = useSharedResources()
  const mats = useSignMaterials(advisory?.sign ?? '')
  const positions = useMemo(() => warningSignPositions(), [])
  const blinkRef = useRef(null)

  // Alternate the two beacons without re-rendering React.
  useFrame(() => {
    if (!mats) return
    const on = flashOn(performance.now())
    if (on === blinkRef.current) return
    blinkRef.current = on
    mats.left.opacity = on ? 1 : 0.08
    mats.right.opacity = on ? 0.08 : 1
  })

  if (!advisory || !mats) return null
  return positions.map((p) => {
    const [x, , z] = worldToScene(p)
    return (
      <group key={p.dir} position={[x, 0, z]}>
        <mesh
          geometry={geometries.cylinder}
          material={materials.pole}
          scale={[1.1, POST_HEIGHT, 1.1]}
          position={[0, POST_HEIGHT / 2, 0]}
          castShadow
          dispose={null}
        />
        <sprite material={mats.face} scale={[FACE_SIZE, FACE_SIZE, 1]} position={[0, POST_HEIGHT + FACE_SIZE / 2 - 4, 0]} dispose={null} />
        <sprite material={mats.left} scale={[9, 9, 1]} position={[-8, POST_HEIGHT + FACE_SIZE + 1, 0]} dispose={null} />
        <sprite material={mats.right} scale={[9, 9, 1]} position={[8, POST_HEIGHT + FACE_SIZE + 1, 0]} dispose={null} />
      </group>
    )
  })
}
