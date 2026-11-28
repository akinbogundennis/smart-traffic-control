// Weather presentation for the 3D scene.
//
// Purely visual. It reads `snapshot.weatherKey` and never touches the
// simulation's weather settings (speeds, yellow and all-red times).

import { createRng } from '../../../../utils/rng.js'
import { QUALITY } from '../quality.js'

export const WEATHER_LOOK = Object.freeze({
  clear: Object.freeze({
    key: 'clear',
    background: '#9fc2dc',
    hemisphere: 0.75,
    sun: 1.9,
    fog: null,
    rain: false,
    asphalt: Object.freeze({ color: '#3b4048', roughness: 0.92 }),
  }),
  rain: Object.freeze({
    key: 'rain',
    background: '#6f7b88',
    hemisphere: 0.55,
    sun: 0.8,
    fog: Object.freeze({ color: '#7b8794', near: 900, far: 1900 }),
    rain: true,
    asphalt: Object.freeze({ color: '#2b3037', roughness: 0.45 }),
  }),
  fog: Object.freeze({
    key: 'fog',
    background: '#a8b2bc',
    hemisphere: 0.7,
    sun: 0.7,
    fog: Object.freeze({ color: '#aab4be', near: 650, far: 1350 }),
    rain: false,
    asphalt: Object.freeze({ color: '#3b4048', roughness: 0.85 }),
  }),
})

export function weatherLook(key) {
  return WEATHER_LOOK[key] ?? WEATHER_LOOK.clear
}

// Rain volume, in scene units, centred on the intersection.
export const RAIN_VOLUME = Object.freeze({ halfWidth: 460, height: 320, dropLength: 14, speed: 520 })

export function rainCount(tierKey) {
  return (QUALITY[tierKey] ?? QUALITY.low).rainParticles
}

// Seeded starting positions: [x, y, z] per drop.
export function initRain(count, seed = 'rain') {
  const rng = createRng(`${seed}:${count}`)
  const drops = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    drops[i * 3] = rng.float(-RAIN_VOLUME.halfWidth, RAIN_VOLUME.halfWidth)
    drops[i * 3 + 1] = rng.float(0, RAIN_VOLUME.height)
    drops[i * 3 + 2] = rng.float(-RAIN_VOLUME.halfWidth, RAIN_VOLUME.halfWidth)
  }
  return drops
}

// Advance drops by dt seconds, wrapping them back to the top of the volume.
// dt is capped so resuming a background tab does not jump.
export function stepRain(drops, dt) {
  const step = Math.min(Math.max(dt, 0), 0.1) * RAIN_VOLUME.speed
  const h = RAIN_VOLUME.height
  for (let i = 1; i < drops.length; i += 3) {
    let y = drops[i] - step
    y = ((y % h) + h) % h
    drops[i] = y
  }
  return drops
}
