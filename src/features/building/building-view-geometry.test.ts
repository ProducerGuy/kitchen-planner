import { describe, expect, it } from 'vitest'
import { computeViewTransform } from './building-view-geometry'

describe('computeViewTransform', () => {
  it('fits bounds into the canvas with a uniform, margin-aware scale', () => {
    // 4000 x 2000 mm into 840 x 720 px with a 44 px margin.
    // x fit: (840-88)/4000 = 0.188; y fit: (720-88)/2000 = 0.316; min = 0.188.
    const transform = computeViewTransform({ minX: 0, minY: 0, maxX: 4000, maxY: 2000 }, { width: 840, height: 720 })
    expect(transform.pixelsPerMm).toBeCloseTo((840 - 88) / 4000, 6)
    // Top-left corner maps to the centred origin.
    const topLeft = transform.toScreen({ x: 0, y: 0 })
    expect(topLeft.x).toBeCloseTo(transform.originX, 6)
    expect(topLeft.y).toBeCloseTo(transform.originY, 6)
  })

  it('centres the content within the canvas', () => {
    const transform = computeViewTransform({ minX: 0, minY: 0, maxX: 4000, maxY: 2000 }, { width: 840, height: 720 })
    const topLeft = transform.toScreen({ x: 0, y: 0 })
    const bottomRight = transform.toScreen({ x: 4000, y: 2000 })
    // Equal empty margin on left/right and top/bottom.
    expect(topLeft.x).toBeCloseTo(840 - bottomRight.x, 4)
    expect(topLeft.y).toBeCloseTo(720 - bottomRight.y, 4)
  })

  it('scales a millimetre span to pixels consistently with toScreen', () => {
    const transform = computeViewTransform({ minX: 0, minY: 0, maxX: 1000, maxY: 1000 }, { width: 520, height: 520 })
    expect(transform.scale(100)).toBeCloseTo(100 * transform.pixelsPerMm, 6)
  })

  it('never produces a negative scale for a tiny canvas', () => {
    const transform = computeViewTransform({ minX: 0, minY: 0, maxX: 4000, maxY: 4000 }, { width: 40, height: 40 })
    expect(transform.pixelsPerMm).toBeGreaterThanOrEqual(0)
  })

  it('toWorld inverts toScreen (drag positions map back to millimetres)', () => {
    const transform = computeViewTransform({ minX: 0, minY: 0, maxX: 4000, maxY: 3000 }, { width: 800, height: 700 })
    const world = { x: 1234, y: 2222 }
    const screen = transform.toScreen(world)
    const back = transform.toWorld(screen.x, screen.y)
    expect(back.x).toBeCloseTo(world.x, 4)
    expect(back.y).toBeCloseTo(world.y, 4)
  })
})
