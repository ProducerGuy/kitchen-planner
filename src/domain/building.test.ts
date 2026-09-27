import { describe, expect, it } from 'vitest'
import type { Building, Level, Wall } from './building'
import { buildingSchema } from './building-schema'

/**
 * A realistic building: a 6.0 x 4.0 m floor split into two rooms by ONE shared interior
 * wall (`w-mid`, referenced by both room loops — the shared-wall model), sitting on a
 * foundation level. Typing the fixture as `Building` makes it a compile-time conformance
 * check too; every test derives from this valid fixture and breaks one thing at runtime.
 */
const wall = (id: string, aVertexId: string, bVertexId: string, type: 'interior' | 'exterior'): Wall => ({
  id, aVertexId, bVertexId, type,
  thicknessMm: type === 'exterior' ? 200 : 100,
  heightMm: 2800,
  dimensionRef: 'inside',
  joinA: 'rigid',
  joinB: 'rigid',
  openings: [],
})

const foundationWall = (id: string, aVertexId: string, bVertexId: string): Wall => ({
  id, aVertexId, bVertexId, type: 'foundation',
  thicknessMm: 300, heightMm: 300, dimensionRef: 'center', joinA: 'rigid', joinB: 'rigid', openings: [],
})

const floorLevel: Level = {
  id: 'level-0',
  name: 'Ground floor',
  kind: 'floor',
  elevationMm: 300,
  heightMm: 2800,
  slabThicknessMm: 150,
  vertices: [
    { id: 'v1', xMm: 0, yMm: 0 },
    { id: 'v2', xMm: 3000, yMm: 0 },
    { id: 'v3', xMm: 6000, yMm: 0 },
    { id: 'v4', xMm: 0, yMm: 4000 },
    { id: 'v5', xMm: 3000, yMm: 4000 },
    { id: 'v6', xMm: 6000, yMm: 4000 },
  ],
  walls: [
    wall('w-n1', 'v1', 'v2', 'exterior'),
    wall('w-n2', 'v2', 'v3', 'exterior'),
    wall('w-e', 'v3', 'v6', 'exterior'),
    wall('w-s2', 'v6', 'v5', 'exterior'),
    wall('w-s1', 'v5', 'v4', 'exterior'),
    wall('w-w', 'v4', 'v1', 'exterior'),
    wall('w-mid', 'v2', 'v5', 'interior'),
  ],
  rooms: [
    { id: 'room-a', name: 'Kitchen', function: 'kitchen', wallLoopIds: ['w-n1', 'w-mid', 'w-s1', 'w-w'] },
    { id: 'room-b', name: 'Dining', function: 'dining', wallLoopIds: ['w-n2', 'w-e', 'w-s2', 'w-mid'] },
  ],
  dividers: [],
  pillars: [],
  zones: [],
  locked: false,
  structuralNotes: [],
}

const foundationLevel: Level = {
  id: 'foundation',
  name: 'Foundation',
  kind: 'foundation',
  elevationMm: 0,
  heightMm: 300,
  slabThicknessMm: 300,
  vertices: [
    { id: 'f1', xMm: 0, yMm: 0 },
    { id: 'f2', xMm: 6000, yMm: 0 },
    { id: 'f3', xMm: 6000, yMm: 4000 },
    { id: 'f4', xMm: 0, yMm: 4000 },
  ],
  walls: [
    foundationWall('fw-n', 'f1', 'f2'),
    foundationWall('fw-e', 'f2', 'f3'),
    foundationWall('fw-s', 'f3', 'f4'),
    foundationWall('fw-w', 'f4', 'f1'),
  ],
  rooms: [],
  dividers: [],
  pillars: [],
  zones: [],
  linkedFromLevelId: 'level-0',
  locked: false,
  structuralNotes: [],
}

const validBuilding: Building = {
  levels: [foundationLevel, floorLevel],
  activeLevelId: 'level-0',
  defaults: { wallType: 'interior', wallHeightMm: 2800, thicknessMm: 100 },
}

const clone = (): Building => structuredClone(validBuilding)

describe('building schema', () => {
  it('accepts a complete two-room-on-foundation building', () => {
    expect(buildingSchema.safeParse(validBuilding).success).toBe(true)
  })

  it('keeps the shared interior wall referenced by both rooms', () => {
    const parsed = buildingSchema.parse(validBuilding)
    expect(parsed.levels[1].rooms[0].wallLoopIds).toContain('w-mid')
    expect(parsed.levels[1].rooms[1].wallLoopIds).toContain('w-mid')
  })

  it('rejects a building with no levels', () => {
    expect(buildingSchema.safeParse({ ...clone(), levels: [] }).success).toBe(false)
  })

  it('rejects an active level that does not exist', () => {
    expect(buildingSchema.safeParse({ ...clone(), activeLevelId: 'ghost-level' }).success).toBe(false)
  })

  it('rejects duplicate level IDs', () => {
    const building = clone()
    building.levels.push(structuredClone(building.levels[1]))
    expect(buildingSchema.safeParse(building).success).toBe(false)
  })

  it('rejects a wall whose vertex does not exist in the level', () => {
    const building = clone()
    building.levels[1].walls[0].aVertexId = 'missing-vertex'
    expect(buildingSchema.safeParse(building).success).toBe(false)
  })

  it('rejects a zero-length wall (same vertex both ends)', () => {
    const building = clone()
    building.levels[1].walls[0].bVertexId = building.levels[1].walls[0].aVertexId
    expect(buildingSchema.safeParse(building).success).toBe(false)
  })

  it('rejects a zero-length wall (two distinct but coincident vertices)', () => {
    const building = clone()
    // Move v2 onto v1 so wall w-n1 (v1 -> v2) collapses to a point.
    const v2 = building.levels[1].vertices.find((vertex) => vertex.id === 'v2')!
    v2.xMm = 0
    v2.yMm = 0
    expect(buildingSchema.safeParse(building).success).toBe(false)
  })

  it('rejects duplicate vertex, wall, and room IDs within a level', () => {
    const dupVertex = clone()
    dupVertex.levels[1].vertices.push(structuredClone(dupVertex.levels[1].vertices[0]))
    expect(buildingSchema.safeParse(dupVertex).success).toBe(false)

    const dupWall = clone()
    dupWall.levels[1].walls.push(structuredClone(dupWall.levels[1].walls[0]))
    expect(buildingSchema.safeParse(dupWall).success).toBe(false)

    const dupRoom = clone()
    dupRoom.levels[1].rooms.push(structuredClone(dupRoom.levels[1].rooms[0]))
    expect(buildingSchema.safeParse(dupRoom).success).toBe(false)
  })

  it('rejects a room boundary referencing a non-existent wall', () => {
    const building = clone()
    building.levels[1].rooms[0].wallLoopIds = ['w-n1', 'w-mid', 'w-s1', 'ghost-wall']
    expect(buildingSchema.safeParse(building).success).toBe(false)
  })

  it('rejects a room loop with fewer than three walls', () => {
    const building = clone()
    building.levels[1].rooms[0].wallLoopIds = ['w-n1', 'w-mid']
    expect(buildingSchema.safeParse(building).success).toBe(false)
  })

  it('rejects an unknown dimension reference and an unknown join state', () => {
    const badRef = clone()
    ;(badRef.levels[1].walls[0] as { dimensionRef: string }).dimensionRef = 'edge'
    expect(buildingSchema.safeParse(badRef).success).toBe(false)

    const badJoin = clone()
    ;(badJoin.levels[1].walls[0] as { joinA: string }).joinA = 'welded'
    expect(buildingSchema.safeParse(badJoin).success).toBe(false)
  })

  it('rejects duplicate opening IDs within a wall', () => {
    const building = clone()
    const opening = { id: 'door-1', label: 'Door', kind: 'door' as const, offsetMm: 500, widthMm: 900 }
    building.levels[1].walls[0].openings.push(structuredClone(opening), structuredClone(opening))
    expect(buildingSchema.safeParse(building).success).toBe(false)
  })

  it('accepts a valid wall opening', () => {
    const building = clone()
    building.levels[1].walls[0].openings.push({ id: 'door-1', label: 'Front door', kind: 'door', offsetMm: 500, widthMm: 900 })
    expect(buildingSchema.safeParse(building).success).toBe(true)
  })

  it('rejects an open-plan divider that references a missing or self vertex', () => {
    const missing = clone()
    missing.levels[1].dividers.push({ id: 'd1', aVertexId: 'v1', bVertexId: 'ghost' })
    expect(buildingSchema.safeParse(missing).success).toBe(false)

    const selfLoop = clone()
    selfLoop.levels[1].dividers.push({ id: 'd1', aVertexId: 'v1', bVertexId: 'v1' })
    expect(buildingSchema.safeParse(selfLoop).success).toBe(false)
  })

  it('accepts an open-plan divider between two real vertices', () => {
    const building = clone()
    building.levels[1].dividers.push({ id: 'd1', aVertexId: 'v2', bVertexId: 'v5', label: 'Kitchen / dining line' })
    expect(buildingSchema.safeParse(building).success).toBe(true)
  })

  it('rejects a live link to itself or to a missing level', () => {
    const selfLink = clone()
    selfLink.levels[1].linkedFromLevelId = 'level-0'
    expect(buildingSchema.safeParse(selfLink).success).toBe(false)

    const missingLink = clone()
    missingLink.levels[0].linkedFromLevelId = 'no-such-level'
    expect(buildingSchema.safeParse(missingLink).success).toBe(false)
  })

  it('accepts a foundation level live-linked to the floor above it', () => {
    const parsed = buildingSchema.parse(validBuilding)
    expect(parsed.levels[0].linkedFromLevelId).toBe('level-0')
  })
})
