import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import LegacyIntersectionCanvas from './LegacyIntersectionCanvas.jsx'
import SceneErrorBoundary from './three/SceneErrorBoundary.jsx'
import { detectWebGL } from './webgl.js'

// The center intersection view.
//
// The public interface is unchanged: IntersectionCanvas({ snap, showSensors }).
// It shows the realistic 3D scene when WebGL works, and the original 2D canvas
// otherwise. The 3D code is lazily loaded, so `three` stays out of the
// initial bundle. If the 3D scene fails (import error, render error, or a lost
// WebGL context), the shell switches to 2D and retries 3D once.

const IntersectionScene3D = lazy(() => import('./three/IntersectionScene3D.jsx'))

export const RETRY_DELAY_MS = 2000
const MAX_RETRIES = 1

export default function IntersectionCanvas({ snap, showSensors }) {
  const [mode, setMode] = useState(() => (detectWebGL() ? '3d' : '2d'))
  const [attempt, setAttempt] = useState(0)
  const retries = useRef(0)
  const timer = useRef(null)

  const fail = useCallback(() => {
    setMode('2d')
    if (retries.current >= MAX_RETRIES) return
    retries.current += 1
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setAttempt((a) => a + 1)
      setMode('3d')
    }, RETRY_DELAY_MS)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <div
      className="relative w-full aspect-square overflow-hidden rounded-xl border border-line bg-[#17211b]"
      data-renderer={mode}
    >
      {mode === '3d' ? (
        <SceneErrorBoundary key={attempt} onError={fail}>
          <Suspense fallback={<Loading />}>
            <IntersectionScene3D snap={snap} showSensors={showSensors} onContextLost={fail} />
          </Suspense>
        </SceneErrorBoundary>
      ) : (
        <LegacyIntersectionCanvas snap={snap} showSensors={showSensors} />
      )}
      {snap && <Hud snap={snap} />}
    </div>
  )
}

function Loading() {
  return (
    <div className="absolute inset-0 flex items-center justify-center text-xs text-muted" data-testid="scene-loading">
      Loading 3D intersection…
    </div>
  )
}

function Hud({ snap }) {
  const phaseLabel = snap.phaseKey === 'NS' ? 'North-South' : 'East-West'
  const stageLabel =
    snap.stage === 'green' ? 'GREEN' : snap.stage === 'yellow' ? 'YELLOW' : 'ALL-RED'
  const stageColor =
    snap.stage === 'green'
      ? 'text-signal-green'
      : snap.stage === 'yellow'
        ? 'text-signal-yellow'
        : 'text-signal-red'

  return (
    <div className="absolute top-3 left-3 right-3 flex flex-col items-start gap-2 pointer-events-none">
      {snap.signalFailure ? (
        <div className="bg-black/55 backdrop-blur rounded-lg px-3 py-2 text-xs" data-testid="hud-failure">
          <div className="text-muted">Signal failure</div>
          <div className="font-semibold">All-way stop</div>
          <div className="font-mono text-signal-red animate-pulse">FLASHING RED</div>
        </div>
      ) : (
        <div className="bg-black/55 backdrop-blur rounded-lg px-3 py-2 text-xs">
          <div className="text-muted">Active phase</div>
          <div className="font-semibold">{phaseLabel}</div>
          <div className={`font-mono ${stageColor}`}>
            {stageLabel} · {snap.timeToTransition.toFixed(1)}s
          </div>
        </div>
      )}
      {snap.advisory && (
        <div
          className="bg-[#2a2208]/85 border border-signal-yellow/70 rounded-lg px-3 py-2 text-xs max-w-[260px]"
          data-testid="hud-advisory"
          role="status"
        >
          <div className="font-semibold text-signal-yellow flex items-center gap-1.5">
            <span className="animate-pulse">⚠</span> {snap.advisory.title}
          </div>
          <div className="text-ink/90 mt-0.5">{snap.advisory.message}</div>
        </div>
      )}
      {snap.emergency && (
        <div className="bg-danger/85 rounded-lg px-3 py-2 text-xs font-semibold animate-pulse">
          EMERGENCY · {snap.emergency.dir.toUpperCase()}
          {snap.emergency.granted ? ' (priority granted)' : ' (requesting)'}
        </div>
      )}
    </div>
  )
}
