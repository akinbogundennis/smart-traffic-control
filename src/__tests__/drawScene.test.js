// Exhaustive renderer checks for the combined lane-direction arrows.
//
// drawScene draws onto a recording canvas context, so the tests can inspect
// exactly what each lane marking contains: where it is anchored, how it is
// rotated, and the path it fills. The domain is only 4 approaches x 2 lanes,
// so every case is checked explicitly.

import { describe, expect, it } from 'vitest'
import { drawScene } from '../components/intersection/drawScene.js'
import { C, STOP, HALF_ROAD, HEADING, laneCenter } from '../utils/geometry.js'

class RecordingCanvasContext {
  constructor() {
    this.operations = []
    this.stateStack = []
    this.styles = {}

    for (const property of ['fillStyle', 'strokeStyle', 'lineWidth']) {
      Object.defineProperty(this, property, {
        get: () => this.styles[property],
        set: (value) => {
          this.styles[property] = value
          this.operations.push({ type: 'style', property, value })
        },
      })
    }
  }

  record(type, ...args) {
    this.operations.push({ type, args })
  }

  save() {
    this.stateStack.push({ ...this.styles })
    this.record('save')
  }

  restore() {
    this.styles = this.stateStack.pop()
    this.record('restore')
  }

  translate(x, y) {
    this.record('translate', x, y)
  }

  rotate(angle) {
    this.record('rotate', angle)
  }

  beginPath() {
    this.record('beginPath')
  }

  moveTo(x, y) {
    this.record('moveTo', x, y)
  }

  lineTo(x, y) {
    this.record('lineTo', x, y)
  }

  closePath() {
    this.record('closePath')
  }

  fill() {
    this.record('fill', this.styles.fillStyle)
  }

  stroke() {
    this.record('stroke')
  }

  fillRect(x, y, width, height) {
    this.record('fillRect', x, y, width, height)
  }

  setLineDash(segments) {
    this.record('setLineDash', ...segments)
  }
}

const ARROW_COLOR = '#9fb0c2'
const BACK = STOP + 55

function renderScene() {
  const ctx = new RecordingCanvasContext()
  drawScene(ctx)
  return ctx
}

function extractSavedGroups(operations) {
  const groups = []
  const stack = []

  operations.forEach((operation) => {
    if (operation.type === 'save') {
      stack.push([operation])
      return
    }

    for (const group of stack) group.push(operation)

    if (operation.type === 'restore') {
      groups.push(stack.pop())
    }
  })

  return groups
}

// Split a marking's path commands into closed subpaths of [x, y] points.
function subpaths(marking) {
  const result = []
  let current = null
  for (const { type, args } of marking) {
    if (type === 'moveTo') {
      current = [args]
      result.push(current)
    } else if (type === 'lineTo') {
      current.push(args)
    }
  }
  return result
}

// Shoelace signed area. Its sign gives the winding direction.
function signedArea(points) {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

// Rotate a local vector into world (canvas) space.
function rotate([x, y], angle) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [x * c - y * s, x * s + y * c]
}

// The driver's left, given a forward travel vector in canvas space (+y down).
function driverLeft({ x, y }) {
  return [y, -x]
}

const straightPath = [
  [0, -12],
  [6, 0],
  [2, 0],
  [2, 12],
  [-2, 12],
  [-2, 0],
  [-6, 0],
]

const ROTATION = { north: Math.PI, south: 0, west: Math.PI / 2, east: -Math.PI / 2 }

function anchorFor(approach, lane) {
  switch (approach) {
    case 'north':
      return [laneCenter('north', lane), C - BACK]
    case 'south':
      return [laneCenter('south', lane), C + BACK]
    case 'west':
      return [C - BACK, laneCenter('west', lane)]
    case 'east':
      return [C + BACK, laneCenter('east', lane)]
    default:
      throw new Error(`unknown approach ${approach}`)
  }
}

const CASES = ['north', 'south', 'west', 'east'].flatMap((approach) =>
  [0, 1].map((lane) => ({
    approach,
    lane,
    turn: lane === 0 ? 'left' : 'right',
    anchor: anchorFor(approach, lane),
    rotation: ROTATION[approach],
  })),
)

function markingAt(groups, anchor) {
  return groups.filter((group) =>
    group.some(
      ({ type, args }) => type === 'translate' && args[0] === anchor[0] && args[1] === anchor[1],
    ),
  )
}

describe('drawScene directional arrows', () => {
  it('records every canvas operation category used by drawScene', () => {
    const { operations } = renderScene()
    const operationTypes = new Set(operations.map(({ type }) => type))

    expect(operationTypes).toEqual(
      new Set([
        'style',
        'fillRect',
        'beginPath',
        'moveTo',
        'lineTo',
        'stroke',
        'setLineDash',
        'save',
        'translate',
        'rotate',
        'closePath',
        'fill',
        'restore',
      ]),
    )
  })

  it('draws exactly eight lane markings and leaves no transform state behind', () => {
    const ctx = renderScene()
    const markings = extractSavedGroups(ctx.operations).filter((group) =>
      group.some(({ type }) => type === 'translate'),
    )
    expect(markings).toHaveLength(8)
    expect(ctx.stateStack).toHaveLength(0)
  })

  describe.each(CASES)('$approach approach, lane $lane', ({ approach, lane, turn, anchor, rotation }) => {
    const ctx = renderScene()
    const matches = markingAt(extractSavedGroups(ctx.operations), anchor)
    const marking = matches[0]

    it('has exactly one balanced marking at the unchanged anchor and rotation', () => {
      expect(matches).toHaveLength(1)
      expect(marking[0].type).toBe('save')
      expect(marking.at(-1).type).toBe('restore')
      expect(marking.filter(({ type }) => type === 'save')).toHaveLength(1)
      expect(marking.filter(({ type }) => type === 'restore')).toHaveLength(1)
      expect(marking.filter(({ type }) => type === 'rotate')).toEqual([
        { type: 'rotate', args: [rotation] },
      ])
    })

    it('fills one marking in the existing arrow color', () => {
      expect(marking.filter(({ type }) => type === 'fill')).toEqual([
        { type: 'fill', args: [ARROW_COLOR] },
      ])
    })

    it('keeps the straight shaft unchanged and adds one turn branch', () => {
      const [shaft, branch, ...rest] = subpaths(marking)
      expect(rest).toHaveLength(0)
      expect(shaft).toEqual(straightPath)
      expect(branch).toHaveLength(7)
    })

    it('points the branch to the correct side for the driver', () => {
      const [, branch] = subpaths(marking)
      const tip = branch.reduce((far, p) => (Math.abs(p[0]) > Math.abs(far[0]) ? p : far))
      expect(Math.abs(tip[0])).toBe(12)
      expect(tip[1]).toBe(0)

      // Local forward is -y. After rotation it must match the travel direction.
      const forward = rotate([0, -1], rotation)
      expect(forward[0]).toBeCloseTo(HEADING[approach].x)
      expect(forward[1]).toBeCloseTo(HEADING[approach].y)

      const tipWorld = rotate([Math.sign(tip[0]), 0], rotation)
      const left = driverLeft(HEADING[approach])
      const expected = turn === 'left' ? left : [-left[0], -left[1]]
      expect(tipWorld[0]).toBeCloseTo(expected[0])
      expect(tipWorld[1]).toBeCloseTo(expected[1])
    })

    it('winds the branch the same way as the shaft so the overlap stays filled', () => {
      const [shaft, branch] = subpaths(marking)
      expect(Math.sign(signedArea(branch))).toBe(Math.sign(signedArea(shaft)))
    })
  })

  // Feature: lane-direction-arrows, Property 1 and Property 2.
  // Validates: Requirements 1.1-1.4, 2.1-2.4
  it('mirrors the left and right branches while sharing the straight shaft', () => {
    const groups = extractSavedGroups(renderScene().operations)
    for (const approach of ['north', 'south', 'west', 'east']) {
      const [left] = markingAt(groups, anchorFor(approach, 0))
      const [right] = markingAt(groups, anchorFor(approach, 1))
      const [leftShaft, leftBranch] = subpaths(left)
      const [rightShaft, rightBranch] = subpaths(right)

      expect(rightShaft).toEqual(leftShaft)
      const key = ([x, y]) => `${x},${y}`
      const mirrored = new Set(leftBranch.map(([x, y]) => key([-x, y])))
      expect(new Set(rightBranch.map(key))).toEqual(mirrored)
    }
  })

  // Feature: lane-direction-arrows, Property 3.
  // Validates: Requirements 3.1-3.6
  it('places every marking on the US drive-on-the-right inbound half', () => {
    for (const approach of ['north', 'south', 'west', 'east']) {
      const lane0 = laneCenter(approach, 0)
      const lane1 = laneCenter(approach, 1)

      // Lane 0 is nearer the centre line than lane 1.
      expect(Math.abs(lane0 - C)).toBeLessThan(Math.abs(lane1 - C))

      const [lo, hi] = {
        north: [C - HALF_ROAD, C], // west half
        south: [C, C + HALF_ROAD], // east half
        west: [C, C + HALF_ROAD], // south half
        east: [C - HALF_ROAD, C], // north half
      }[approach]
      for (const cross of [lane0, lane1]) {
        expect(cross).toBeGreaterThan(lo)
        expect(cross).toBeLessThan(hi)
      }
    }
  })
})
