import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import VehicleMesh from './VehicleMesh.jsx'
import { projectVehicles } from './vehicleDescriptor.js'
import { acceptSnapshot, createFrameMap, evaluatePose } from './poseInterpolation.js'
import { edgeOpacity } from '../sceneGeometry.js'

// Keeps one mesh per vehicle id and animates them between snapshots.
//
// React only reconciles which vehicles exist (when a snapshot arrives). The
// per-frame pose and edge opacity are written straight to each mesh through
// its registered handle, so the 60 fps loop never triggers a React render.

const warnVehicle = (v) => {
  if (import.meta.env?.DEV) console.warn('[3D] skipped vehicle with invalid fields', v?.id)
}

export default function VehicleFleet({ vehicles }) {
  const frameMap = useRef(createFrameMap())
  const handles = useRef(new Map())
  const descriptors = useMemo(() => projectVehicles(vehicles, warnVehicle), [vehicles])

  // Accept the new snapshot before the frame that first shows it.
  useLayoutEffect(() => {
    acceptSnapshot(frameMap.current, descriptors, performance.now())
  }, [descriptors])

  useLayoutEffect(
    () => () => {
      frameMap.current = createFrameMap()
      handles.current.clear()
    },
    [],
  )

  const register = useCallback((id, handle) => {
    if (handle) handles.current.set(id, handle)
    else handles.current.delete(id)
  }, [])

  useFrame((state) => {
    const now = performance.now()
    const time = state.clock.elapsedTime
    for (const [id, entry] of frameMap.current.entries) {
      const handle = handles.current.get(id)
      if (!handle) continue
      const pose = evaluatePose(entry, now)
      handle.apply(pose, edgeOpacity(pose), time)
    }
  })

  return descriptors.map((d) => (
    <VehicleMesh
      key={d.id}
      descriptor={d}
      register={register}
      initialPose={d}
      initialOpacity={edgeOpacity(d)}
    />
  ))
}
