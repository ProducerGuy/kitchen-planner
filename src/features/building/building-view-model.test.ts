import { describe, expect, it } from 'vitest'
import { computeViewGeometry } from './building-view-model'
import { computeViewTransform } from './building-view-geometry'
import { levelBoundsMm } from '../../domain/building-geometry'
import { architectureToBuilding } from '../../domain/architecture-to-building'
import { createSeedProject } from '../../domain/seed-project'
import type { Level } from '../../domain/building'

const seedFloor = (): Level => {
  const building = architectureToBuilding(createSeedProject().architecture)
  return building.levels.find((level) => level.kind === 'floor')!
}

const transformFor = (level: Level) => computeViewTransform(levelBoundsMm(level), { width: 800, height: 800 })

describe('computeViewGeometry', () => {
  it('emits one room polygon with a label at its centroid', () => {
    const level = seedFloor()
    const view = computeViewGeometry(level, transformFor(level))
    expect(view.rooms).toHaveLength(1)
    expect(view.rooms[0].label?.text).toBe('Room 1')
    // Flat [x,y,...] pairs, one per polygon vertex.
    expect(view.rooms[0].points.length).toBe(level.vertices.length * 2)
  })

  it('emits one wall line per wall, stroked at least the minimum width', () => {
    const level = seedFloor()
    const view = computeViewGeometry(level, transformFor(level))
    expect(view.walls).toHaveLength(level.walls.length)
    view.walls.forEach((wall) => {
      expect(wall.points).toHaveLength(4)
      expect(wall.strokeWidth).toBeGreaterThanOrEqual(2)
    })
  })

  it('emits an opening mark for every wall opening (seed kitchen has four)', () => {
    const level = seedFloor()
    const totalOpenings = level.walls.reduce((sum, wall) => sum + wall.openings.length, 0)
    const view = computeViewGeometry(level, transformFor(level))
    expect(totalOpenings).toBe(4)
    expect(view.openings).toHaveLength(4)
    view.openings.forEach((opening) => expect(opening.points).toHaveLength(4))
  })

  it('maps every vertex to a screen dot inside the canvas', () => {
    const level = seedFloor()
    const view = computeViewGeometry(level, transformFor(level))
    expect(view.vertices).toHaveLength(level.vertices.length)
    view.vertices.forEach((vertex) => {
      expect(vertex.x).toBeGreaterThanOrEqual(0)
      expect(vertex.x).toBeLessThanOrEqual(800)
      expect(vertex.y).toBeGreaterThanOrEqual(0)
      expect(vertex.y).toBeLessThanOrEqual(800)
    })
  })
})
