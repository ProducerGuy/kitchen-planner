import { describe, expect, it } from 'vitest'
import { architectureToBuilding, buildingToArchitecture, FOUNDATION_LEVEL_ID } from './architecture-to-building'
import { buildingSchema } from './building-schema'
import { wallEndpoints, wallOpeningWorldEnds } from './building-geometry'
import { architectureOpeningEnds, doorSwingGeometry } from './opening-geometry'
import { createSeedProject } from './seed-project'
import type { Building } from './building'
import type { Architecture, PointMm } from './project'

const near = (a: PointMm, b: PointMm, tol = 1e-6) => Math.hypot(a.x - b.x, a.y - b.y) <= tol
const sameSpan = (first: { start: PointMm; end: PointMm }, second: { start: PointMm; end: PointMm }) =>
  (near(first.start, second.start) && near(first.end, second.end)) ||
  (near(first.start, second.end) && near(first.end, second.start))

const floorOf = (building: Building) => building.levels.find((level) => level.kind === 'floor')!

/** Locate a migrated opening by id and return it with its wall's world endpoints. */
function migratedOpening(building: Building, id: string) {
  const floor = floorOf(building)
  for (const wall of floor.walls) {
    const opening = wall.openings.find((candidate) => candidate.id === id)
    if (opening) return { opening, ...wallEndpoints(floor, wall) }
  }
  throw new Error(`Migrated opening ${id} not found`)
}

// Real data: the actual bundled kitchen, with its jagged 6-point polygon and 4 openings.
const seedArchitecture = createSeedProject().architecture

describe('architecture ⇄ building conversion', () => {
  it('produces a schema-valid building from the real seed kitchen', () => {
    const parsed = buildingSchema.safeParse(architectureToBuilding(seedArchitecture))
    expect(parsed.success).toBe(true)
  })

  it('preserves the room polygon, envelope size, and wall height', () => {
    const floor = floorOf(architectureToBuilding(seedArchitecture))
    const polygon = floor.vertices.map((vertex) => ({ x: vertex.xMm, y: vertex.yMm }))
    expect(polygon).toEqual(seedArchitecture.roomPolygon)
    expect(floor.walls).toHaveLength(seedArchitecture.roomPolygon.length)
    expect(floor.heightMm).toBe(seedArchitecture.wallHeightMm)
  })

  it('re-anchors every opening to the same real-world position', () => {
    const building = architectureToBuilding(seedArchitecture)
    expect(seedArchitecture.openings.length).toBeGreaterThan(0)
    for (const source of seedArchitecture.openings) {
      const original = architectureOpeningEnds(seedArchitecture, source)
      const { opening, a, b } = migratedOpening(building, source.id)
      expect(sameSpan(wallOpeningWorldEnds(a, b, opening), original)).toBe(true)
      expect(opening.widthMm).toBeCloseTo(source.widthMm, 6)
    }
  })

  it('preserves the door hinge world position (D2 staff entrance)', () => {
    const building = architectureToBuilding(seedArchitecture)
    const d2 = seedArchitecture.openings.find((opening) => opening.id === 'd2')!
    const originalEnds = architectureOpeningEnds(seedArchitecture, d2)
    const originalHinge = d2.swingHinge === 'end' ? originalEnds.end : originalEnds.start
    const { opening, a, b } = migratedOpening(building, 'd2')
    const migratedEnds = wallOpeningWorldEnds(a, b, opening)
    const migratedHinge = opening.swingHinge === 'end' ? migratedEnds.end : migratedEnds.start
    expect(near(migratedHinge, originalHinge)).toBe(true)
  })

  it('carries pillars and storage zones onto the floor level unchanged', () => {
    const floor = floorOf(architectureToBuilding(seedArchitecture))
    expect(floor.pillars).toEqual(seedArchitecture.pillars)
    expect(floor.zones).toEqual(seedArchitecture.storageZones)
  })

  it('adds a foundation level live-linked to the floor', () => {
    const building = architectureToBuilding(seedArchitecture)
    const foundation = building.levels.find((level) => level.id === FOUNDATION_LEVEL_ID)!
    expect(foundation.kind).toBe('foundation')
    expect(foundation.linkedFromLevelId).toBe(building.activeLevelId)
  })

  it('round-trips architecture → building → architecture with identical geometry', () => {
    const roundTripped = buildingToArchitecture(architectureToBuilding(seedArchitecture))
    expect(roundTripped.roomPolygon).toEqual(seedArchitecture.roomPolygon)
    expect(roundTripped.widthMm).toBe(seedArchitecture.widthMm)
    expect(roundTripped.depthMm).toBe(seedArchitecture.depthMm)
    expect(roundTripped.wallHeightMm).toBe(seedArchitecture.wallHeightMm)
    expect(roundTripped.locked).toBe(seedArchitecture.locked)
    expect(roundTripped.pillars).toEqual(seedArchitecture.pillars)
    expect(roundTripped.storageZones).toEqual(seedArchitecture.storageZones)

    // Every opening lands in exactly the same place after the round trip.
    for (const source of seedArchitecture.openings) {
      const roundTrippedOpening = roundTripped.openings.find((opening) => opening.id === source.id)!
      expect(sameSpan(
        architectureOpeningEnds(roundTripped, roundTrippedOpening),
        architectureOpeningEnds(seedArchitecture, source),
      )).toBe(true)
    }
  })

  it('round-trips the door swing geometry (hinge, radius, open sweep)', () => {
    const roundTripped = buildingToArchitecture(architectureToBuilding(seedArchitecture))
    const originalD2 = seedArchitecture.openings.find((opening) => opening.id === 'd2')!
    const roundTrippedD2 = roundTripped.openings.find((opening) => opening.id === 'd2')!
    const original = doorSwingGeometry(seedArchitecture, originalD2)!
    const result = doorSwingGeometry(roundTripped, roundTrippedD2)!
    expect(near(result.hinge, original.hinge)).toBe(true)
    expect(near(result.openEnd, original.openEnd)).toBe(true)
    expect(result.radiusMm).toBeCloseTo(original.radiusMm, 6)
  })

  it('handles a simple rectangular room', () => {
    const rectangle: Architecture = {
      widthMm: 4000,
      depthMm: 3000,
      wallHeightMm: 2600,
      roomPolygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }],
      openings: [{ id: 'front', label: 'Front door', kind: 'door', wall: 'top', offsetMm: 1500, widthMm: 900, doorType: 'hinged', swingHinge: 'start', swingDirection: 'inward', swingDepthMm: 900 }],
      pillars: [],
      storageZones: [],
      locked: false,
    }
    const building = architectureToBuilding(rectangle)
    expect(buildingSchema.safeParse(building).success).toBe(true)
    const roundTripped = buildingToArchitecture(building)
    expect(roundTripped.roomPolygon).toEqual(rectangle.roomPolygon)
    expect(sameSpan(
      architectureOpeningEnds(roundTripped, roundTripped.openings[0]),
      architectureOpeningEnds(rectangle, rectangle.openings[0]),
    )).toBe(true)
  })
})
