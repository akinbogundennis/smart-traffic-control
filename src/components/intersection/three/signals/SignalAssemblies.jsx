import { useEffect, useMemo, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { LIGHT } from '../../../../utils/constants.js'
import { flashOn } from '../../warningSigns.js'
import * as THREE from 'three'
import { useSharedResources } from '../resources.js'
import { worldToScene } from '../sceneGeometry.js'
import { SIGNAL, signalDescriptors } from './signalDescriptors.js'

// Pole-mounted signal assemblies. Lenses use shared lit/unlit materials, and
// a camera-facing glow sprite marks each lit lens, so the signal state stays
// readable even for heads facing away from the fixed camera.

const GLOW = { red: '#ff4a3d', yellow: '#ffd23f', green: '#3dff88' }

function makeGlowTexture() {
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function useGlowMaterials() {
  const mats = useMemo(() => {
    const map = makeGlowTexture()
    const make = (hex) =>
      new THREE.SpriteMaterial({
        map,
        color: hex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    return { map, red: make(GLOW.red), yellow: make(GLOW.yellow), green: make(GLOW.green) }
  }, [])
  useEffect(
    () => () => {
      mats.red.dispose()
      mats.yellow.dispose()
      mats.green.dispose()
      mats.map?.dispose()
    },
    [mats],
  )
  return mats
}

function Head({ head, faceYaw, resources, glow }) {
  const { geometries: g, materials: m } = resources
  const { width, height, depth } = SIGNAL.head
  const [x, , z] = worldToScene(head)
  const r = SIGNAL.lensRadius
  return (
    <group position={[x, SIGNAL.headCenterHeight, z]} rotation={[0, faceYaw, 0]}>
      {/* Black backplate, yellow housing; lenses on the front (local -z). */}
      <mesh geometry={g.box} material={m.backplate} scale={[width + 6, height + 6, 0.8]} position={[0, 0, depth / 2 + 0.4]} dispose={null} castShadow />
      <mesh geometry={g.box} material={m.housing} scale={[width, height, depth]} dispose={null} castShadow />
      {head.lenses.map((lens, i) => {
        const y = (1 - i) * SIGNAL.lensSpacing
        return (
          <group key={lens.color} position={[0, y, -depth / 2]}>
            <mesh geometry={g.sphere} material={m.lens[lens.color][lens.on ? 'on' : 'off']} scale={[r, r, r * 0.55]} dispose={null} />
            <mesh geometry={g.box} material={m.visor} scale={[width * 0.9, 0.7, 3.4]} position={[0, r + 0.5, -1.6]} dispose={null} />
            {lens.on && glow[lens.color] && (
              <sprite material={glow[lens.color]} scale={[r * 6, r * 6, 1]} position={[0, 0, -2.5]} dispose={null} />
            )}
          </group>
        )
      })}
    </group>
  )
}

function Assembly({ assembly, resources, glow }) {
  const { geometries: g, materials: m } = resources
  const [px, , pz] = worldToScene(assembly.pole)
  const [ax, , az] = worldToScene(assembly.armEnd)
  const armLength = Math.hypot(ax - px, az - pz)
  const armYaw = Math.atan2(-(az - pz), ax - px)
  return (
    <group>
      <mesh geometry={g.cylinder} material={m.pole} scale={[1.7, SIGNAL.poleHeight, 1.7]} position={[px, SIGNAL.poleHeight / 2, pz]} dispose={null} castShadow />
      <mesh
        geometry={g.box}
        material={m.pole}
        scale={[armLength, 1.8, 1.8]}
        position={[(px + ax) / 2, SIGNAL.armHeight, (pz + az) / 2]}
        rotation={[0, armYaw, 0]}
        dispose={null}
        castShadow
      />
      {assembly.heads.map((head) => {
        const [hx, , hz] = worldToScene(head)
        const hangerTop = SIGNAL.armHeight
        const hangerBottom = SIGNAL.headCenterHeight + SIGNAL.head.height / 2
        return (
          <group key={head.lane}>
            <mesh geometry={g.box} material={m.pole} scale={[0.8, hangerTop - hangerBottom, 0.8]} position={[hx, (hangerTop + hangerBottom) / 2, hz]} dispose={null} />
            <Head head={head} faceYaw={assembly.faceYaw} resources={resources} glow={glow} />
          </group>
        )
      })}
    </group>
  )
}

const warnLight = (dir, value) => {
  if (import.meta.env?.DEV) console.warn(`[3D] unknown light "${value}" for ${dir}; showing red`)
}

export default function SignalAssemblies({ lights }) {
  const resources = useSharedResources()
  const glow = useGlowMaterials()
  // Flashing red only re-renders on each on/off change, twice a second.
  const flashing = Object.values(lights).some((l) => l === LIGHT.FLASH_RED)
  const [blink, setBlink] = useState(true)
  useFrame(() => {
    if (!flashing) return
    const on = flashOn(performance.now())
    if (on !== blink) setBlink(on)
  })
  const assemblies = useMemo(() => signalDescriptors(lights, warnLight, blink), [lights, blink])
  return assemblies.map((a) => <Assembly key={a.dir} assembly={a} resources={resources} glow={glow} />)
}
