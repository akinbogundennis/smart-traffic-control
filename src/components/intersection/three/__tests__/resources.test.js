// Scene resource ownership: every shared GPU object is freed on dispose.
// Validates: Requirements 10.9, 12.5, 12.6

import { describe, expect, it, vi } from 'vitest'
import { createSharedResources } from '../resources.js'

function allOwned(res) {
  const lens = Object.values(res.materials.lens).flatMap((l) => [l.on, l.off])
  const { lens: _lens, ...plain } = res.materials
  return [...Object.values(res.geometries), ...Object.values(plain), ...lens]
}

describe('shared scene resources', () => {
  it('tracks every shared geometry and material', () => {
    const res = createSharedResources()
    expect(res.size()).toBe(allOwned(res).length)
    res.dispose()
  })

  it('disposes each owned object on dispose, and stays safe to dispose again', () => {
    const res = createSharedResources()
    const spies = allOwned(res).map((o) => vi.spyOn(o, 'dispose'))
    res.dispose()
    for (const s of spies) expect(s).toHaveBeenCalledTimes(1)
    // React 18 Strict Mode can run the cleanup twice in development.
    expect(() => res.dispose()).not.toThrow()
    expect(res.disposeCount).toBe(2)
  })

  it('does not grow across ten mount and unmount cycles', () => {
    for (let i = 0; i < 10; i++) {
      const res = createSharedResources()
      const before = res.size()
      res.dispose()
      expect(res.size()).toBe(before)
    }
  })
})
