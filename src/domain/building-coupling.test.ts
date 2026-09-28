import { describe, expect, it } from 'vitest'
import { architectureToBuilding, FOUNDATION_LEVEL_ID } from './architecture-to-building'
import { buildingSchema } from './building-schema'
import { moveVertex, recomputeRoomGeometry, syncLinkedFoundations, weldCoincidentVertices } from './building-coupling'
import type { Architecture } from './project'
import type { Level } from './building'

const rectangle: Architecture = {
  widthMm: 4000,
  depthMm: 3000,
  wallHeightMm: 2600,
  roomPolygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }],
  openings: [],
  pillars: [],
  storageZones: [],
  locked: false,
}

const floorId = 'level-0'
const floorOf = (building: { levels: Level[] }) => building.levels.find((level) => level.kind === 'floor')!
const foundationOf = (building: { levels: Level[] }) => building.levels.find((level) => level.id === FOUNDATION_LEVEL_ID)!

describe('building coupling engine', () => {
  it('computes a room area from its wall loop', () => {
    const floor = recomputeRoomGeometry(floorOf(architectureToBuilding(rectangle)))
    expect(floor.rooms[0].cachedAreaMm2).toBeCloseTo(4000 * 3000, 3)
    expect(floor.rooms[0].cachedPoly).toHaveLength(4)
  })

  it('reflows the room when a shared corner moves', () => {
    const moved = moveVertex(architectureToBuilding(rectangle), floorId, 'v1', { x: 5000, y: 0 })
    const floor = floorOf(moved)
    // Corner v1 moves (4000,0) -> (5000,0): the room becomes the quadrilateral
    // (0,0)(5000,0)(4000,3000)(0,3000), area = (4000+5000)/2 * 3000 = 13,500,000 mm².
    expect(floor.rooms[0].cachedAreaMm2).toBeCloseTo(13_500_000, 3)
    expect(floor.vertices.find((vertex) => vertex.id === 'v1')).toMatchObject({ xMm: 5000, yMm: 0 })
  })

  it('does NOT auto-mutate the foundation when a floor wall moves (Dream mode)', () => {
    const building = architectureToBuilding(rectangle)
    const before = foundationOf(building).vertices.map((vertex) => vertex.xMm)
    const moved = moveVertex(building, floorId, 'v1', { x: 5000, y: 0 })
    const after = foundationOf(moved).vertices.map((vertex) => vertex.xMm)
    // The floor now reaches x=5000, but the foundation baseline is left untouched:
    // the app must not silently assert structure (cantilever/setback cases would break).
    expect(after).toEqual(before)
    expect(Math.max(...after)).toBe(4000)
    expect(buildingSchema.safeParse(moved).success).toBe(true)
  })

  it('re-baselines the foundation only when syncLinkedFoundations is explicitly called', () => {
    const moved = moveVertex(architectureToBuilding(rectangle), floorId, 'v1', { x: 5000, y: 0 })
    expect(Math.max(...foundationOf(moved).vertices.map((vertex) => vertex.xMm))).toBe(4000)
    const rebaselined = syncLinkedFoundations(moved, floorId)
    // The opt-in action makes the foundation match the current floor footprint.
    expect(Math.max(...foundationOf(rebaselined).vertices.map((vertex) => vertex.xMm))).toBe(5000)
    expect(buildingSchema.safeParse(rebaselined).success).toBe(true)
  })

  it('leaves the building valid and unchanged when moving a non-existent vertex', () => {
    const building = architectureToBuilding(rectangle)
    expect(moveVertex(building, floorId, 'ghost', { x: 1, y: 1 })).toEqual(building)
  })

  it('welds two near-coincident vertices into one and keeps the level valid', () => {
    const floor = floorOf(architectureToBuilding(rectangle))
    // Nudge v0 (0,0) a hair away, then add nothing — instead move v3 (0,3000) is separate.
    // Simulate a 2 mm gap by splitting a corner: duplicate v0 as a near-neighbour used nowhere
    // meaningful, then weld. Here we move v1 to sit 1.5 mm from v2 and weld.
    const nudged: Level = {
      ...floor,
      vertices: floor.vertices.map((vertex) => (vertex.id === 'v1' ? { ...vertex, xMm: 4000, yMm: 2999 } : vertex)),
    }
    // v1 (4000,2999) and v2 (4000,3000) are 1 mm apart.
    const welded = weldCoincidentVertices(nudged, 2)
    expect(welded.vertices.length).toBe(nudged.vertices.length - 1)
    // The wall that collapsed to zero length (v1->v2) is dropped, and de-referenced from rooms.
    expect(welded.walls.length).toBeLessThan(nudged.walls.length)
    welded.rooms.forEach((room) => room.wallLoopIds.forEach((wallId) => {
      expect(welded.walls.some((wall) => wall.id === wallId)).toBe(true)
    }))
  })

  it('welds nothing when all vertices are far apart', () => {
    const floor = floorOf(architectureToBuilding(rectangle))
    expect(weldCoincidentVertices(floor, 2)).toBe(floor)
  })

  it('is a no-op to sync foundations for a non-floor level id', () => {
    const building = architectureToBuilding(rectangle)
    expect(syncLinkedFoundations(building, FOUNDATION_LEVEL_ID)).toBe(building)
  })
})
