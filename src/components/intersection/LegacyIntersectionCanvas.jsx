import { useEffect, useRef } from 'react'
import { WORLD } from '../../utils/geometry.js'
import { headingAngle, toXY } from '../../utils/geometry.js'
import { drawScene, drawSignals, drawWeather } from './drawScene.js'
import { drawSensors } from './drawHotspots.js'
import { drawVehicle } from './drawVehicle.js'

// The original top-down 2D Canvas intersection. It is kept as the fallback
// for the 3D scene: used when WebGL is unavailable, the 3D chunk fails to
// load, or the 3D scene throws. It renders purely from the snapshot; the HUD
// lives in the IntersectionCanvas shell so both renderers share it.

export default function LegacyIntersectionCanvas({ snap, showSensors }) {
  const canvasRef = useRef(null)
  const flashRef = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return // canvas not available (e.g. non-browser environment)
    // Advance a small flash/weather phase for animated effects.
    flashRef.current = (flashRef.current + 0.08) % 1000

    ctx.clearRect(0, 0, WORLD, WORLD)
    drawScene(ctx)

    if (snap) {
      if (showSensors) drawSensors(ctx, snap.readings)

      for (const v of snap.vehicles) {
        const { x, y } = toXY(v.dir, v.along, v.lane)
        drawVehicle(ctx, {
          x,
          y,
          angle: headingAngle(v.dir),
          length: v.length,
          width: v.width,
          color: v.color,
          type: v.type,
          emergency: v.emergency,
          flashPhase: flashRef.current,
        })
      }

      drawSignals(ctx, snap.lights)
      drawWeather(ctx, snap.weatherKey, flashRef.current)
    }
  }, [snap, showSensors])

  return (
    <canvas
      ref={canvasRef}
      width={WORLD}
      height={WORLD}
      data-testid="legacy-intersection"
      className="w-full h-full block bg-[#17211b]"
    />
  )
}
