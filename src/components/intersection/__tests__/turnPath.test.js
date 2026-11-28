// Smooth rendered turns: the curve joins the straight path with no jump,
// heading changes gradually, and the simulation itself is unaffected.

import { describe, expect, it } from 'vitest'
import { HEADING, WORLD, spawnAlong, toXY } from '../../../utils/geometry.js'
import { FIXED_DT, LIGHT, TURN, VEHICLE_STATUS } from '../../../utils/constants.js'
import { createGenerator, makeVehicle } from '../../../simulation/VehicleGenerator.js'
import { stepMovement } from '../../../simulation/VehicleMovement.js'
import { createRng } from '../../../utils/rng.js'
import { createEngine, runFor, snapshot } from '../../../simulation/SimulationEngine.js'
import { TURN_RADIUS, distanceFromCorner, renderPose } from '../turnPath.js'

const DIRS = ['north', 'south', 'east', 'west']
const GREEN = { north: LIGHT.GREEN, south: LIGHT.GREEN, east: LIGHT.GREEN, west: LIGHT.GREEN }
const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y)))

function driveThrough(dir, turn) {
  const lane = turn === TURN.LEFT ? 0 : 1
  const v = makeVehicle(createGenerator(), createRng('turn'), { dir, lane, simTime: 0, type: 'car', emergency: false, turn })
  v.along = spawnAlong(dir)
  const poses = []
  for (let i = 0; i < 40 * 60 && v.status !== VEHICLE_STATUS.EXITED; i++) {
    const before = { ...v }
    stepMovement([v], { dt: FIXED_DT, lights: GREEN, weatherKey: 'clear' })
    poses.push({ pose: renderPose(v), moved: Math.abs(v.along - before.along) + (v.dir !== before.dir ? 0 : 0), v: { ...v }, prev: before })
  }
  return { v, poses }
}

describe('smooth rendered turns', () => {
  it('leaves straight and emergency vehicles exactly on their lane', () => {
    for (const dir of DIRS) {
      for (const along of [-30, 100, 260, 350, 500]) {
        const straight = { dir, lane: 1, along, turn: TURN.STRAIGHT, turned: false }
        expect(renderPose(straight)).toEqual({ ...toXY(dir, along, 1), heading: HEADING[dir] })
        const em = { dir, lane: 0.5, along, turn: TURN.LEFT, turned: false, emergency: true }
        expect(renderPose(em)).toEqual({ ...toXY(dir, along, 0.5), heading: HEADING[dir] })
      }
    }
  })

  for (const dir of DIRS) {
    for (const turn of [TURN.LEFT, TURN.RIGHT]) {
      it(`curves a ${turn} turn from the ${dir} approach without jumps`, () => {
        const { v, poses } = driveThrough(dir, turn)
        expect(v.turned).toBe(true)
        expect(v.status).toBe(VEHICLE_STATUS.EXITED)

        let maxStepTurn = 0
        let curved = 0
        for (let i = 1; i < poses.length; i++) {
          const a = poses[i - 1].pose
          const b = poses[i].pose
          // Never moves further on screen than the car moved in the simulation.
          // The simulation turns a car once it is within 1 unit of the corner
          // and snaps it onto the corner, so allow that one-unit snap.
          const simMoved = poses[i].v.speed * FIXED_DT + 1
          expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(simMoved)
          maxStepTurn = Math.max(maxStepTurn, angleBetween(a.heading, b.heading))
          const where = distanceFromCorner(poses[i].v)
          if (where && Math.abs(where.d) < TURN_RADIUS[turn]) curved++
        }
        // The old pivot was 90 degrees in one step; now each step turns a few degrees.
        expect(maxStepTurn).toBeLessThan((6 * Math.PI) / 180)
        expect(curved).toBeGreaterThan(10)

        // Ends exactly on the outbound lane.
        const last = poses.at(-1)
        expect(last.pose.heading).toEqual(HEADING[last.v.dir])
      })
    }
  }

  it('does not change simulated positions', () => {
    const a = createEngine({ totalRate: 1, seed: 'turn-iso' })
    const b = createEngine({ totalRate: 1, seed: 'turn-iso' })
    for (let s = 0; s < 600; s++) {
      runFor(a, FIXED_DT * 2)
      runFor(b, FIXED_DT * 2)
      for (const v of snapshot(b).vehicles) renderPose(Object.freeze(v))
    }
    expect(JSON.stringify(snapshot(b))).toBe(JSON.stringify(snapshot(a)))
  })

  it('never draws two vehicles overlapping in heavy turning traffic', () => {
    // Oriented-box overlap (separating axis test) on the rendered poses.
    const corners = (p, len, wid) => {
      const f = p.heading
      const r = { x: -f.y, y: f.x }
      const hl = len / 2
      const hw = wid / 2
      return [
        [p.x + f.x * hl + r.x * hw, p.y + f.y * hl + r.y * hw],
        [p.x + f.x * hl - r.x * hw, p.y + f.y * hl - r.y * hw],
        [p.x - f.x * hl - r.x * hw, p.y - f.y * hl - r.y * hw],
        [p.x - f.x * hl + r.x * hw, p.y - f.y * hl + r.y * hw],
      ]
    }
    const overlap = (A, B) => {
      for (const poly of [A, B]) {
        for (let i = 0; i < 4; i++) {
          const [x1, y1] = poly[i]
          const [x2, y2] = poly[(i + 1) % 4]
          const nx = y2 - y1
          const ny = x1 - x2
          const proj = (P) => P.map(([x, y]) => x * nx + y * ny)
          const pa = proj(A)
          const pb = proj(B)
          const gap = Math.min(Math.max(...pa) - Math.min(...pb), Math.max(...pb) - Math.min(...pa))
          if (gap <= 0.5 * Math.hypot(nx, ny)) return false // separated (0.5 unit tolerance)
        }
      }
      return true
    }
    const onScreen = (p) => p.x >= 0 && p.x <= WORLD && p.y >= 0 && p.y <= WORLD

    let hits = 0
    let turningSeen = 0
    for (const seed of ['ovl-a', 'ovl-b']) {
      const engine = createEngine({ mode: 'adaptive', totalRate: 1.3, seed })
      for (let s = 0; s < 1800; s++) {
        runFor(engine, FIXED_DT * 2)
        const items = snapshot(engine).vehicles.map((v) => ({ v, p: renderPose(v) })).filter(({ p }) => onScreen(p))
        turningSeen += items.filter(({ v }) => v.turn !== TURN.STRAIGHT).length
        for (let i = 0; i < items.length; i++) {
          const A = corners(items[i].p, items[i].v.length, items[i].v.width)
          for (let j = i + 1; j < items.length; j++) {
            const B = corners(items[j].p, items[j].v.length, items[j].v.width)
            if (overlap(A, B)) hits++
          }
        }
      }
    }
    expect(turningSeen).toBeGreaterThan(1000)
    expect(hits).toBe(0)
  }, 60_000)
})
