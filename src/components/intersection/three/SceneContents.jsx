import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import RoadScene from './RoadScene.jsx'
import Environment from './Environment.jsx'
import SignalAssemblies from './signals/SignalAssemblies.jsx'
import WarningSigns from './signals/WarningSigns.jsx'
import VehicleFleet from './vehicles/VehicleFleet.jsx'
import HotspotOverlays from './hotspots/HotspotOverlays.jsx'
import WeatherEffects from './weather/WeatherEffects.jsx'
import { weatherLook } from './weather/weatherDescriptors.js'
import { CAMERA, fitOrthographic } from './cameraFit.js'
import { createFrameMonitor } from './quality.js'

// Fixed camera. Only the orthographic frustum changes, on resize.
function CameraRig() {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  useLayoutEffect(() => {
    camera.manual = true
    camera.position.set(...CAMERA.position)
    camera.up.set(...CAMERA.up)
    camera.lookAt(...CAMERA.target)
    camera.near = CAMERA.near
    camera.far = CAMERA.far
    camera.zoom = 1
    const f = fitOrthographic(size.width, size.height)
    camera.left = f.left
    camera.right = f.right
    camera.top = f.top
    camera.bottom = f.bottom
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height])
  return null
}

// Steps quality down after sustained slow frames.
function QualityMonitor({ onSlow }) {
  const monitor = useRef(createFrameMonitor())
  useFrame((_, delta) => {
    if (monitor.current.push(delta)) onSlow()
  })
  return null
}

function Lights({ look, shadowMapSize }) {
  const shadows = shadowMapSize > 0
  return (
    <>
      <hemisphereLight args={['#dfe9f3', '#46553c', look.hemisphere]} />
      <directionalLight
        position={[-320, 620, 240]}
        intensity={look.sun}
        castShadow={shadows}
        shadow-mapSize={[Math.max(shadowMapSize, 1), Math.max(shadowMapSize, 1)]}
        shadow-camera-left={-520}
        shadow-camera-right={520}
        shadow-camera-top={520}
        shadow-camera-bottom={-520}
        shadow-camera-near={50}
        shadow-camera-far={1800}
        shadow-bias={-0.0008}
      />
    </>
  )
}

export default function SceneContents({ snap, showSensors, quality, onSlow }) {
  const look = weatherLook(snap?.weatherKey)
  const shadows = quality.shadowMapSize > 0
  const lights = useMemo(() => snap?.lights ?? {}, [snap?.lights])
  return (
    <>
      <color attach="background" args={[look.background]} />
      {look.fog && <fog attach="fog" args={[look.fog.color, look.fog.near, look.fog.far]} />}
      <CameraRig />
      <QualityMonitor onSlow={onSlow} />
      <Lights look={look} shadowMapSize={quality.shadowMapSize} />
      <RoadScene quality={quality} look={look} />
      <Environment quality={quality} castShadow={shadows} />
      <SignalAssemblies lights={lights} />
      <WarningSigns advisory={snap?.advisory} />
      {snap && <VehicleFleet vehicles={snap.vehicles} />}
      <HotspotOverlays readings={snap?.readings} visible={showSensors} />
      <WeatherEffects look={look} quality={quality} />
    </>
  )
}
