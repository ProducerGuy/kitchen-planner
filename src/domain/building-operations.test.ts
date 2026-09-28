import { describe, expect, it } from 'vitest'
import { addDivider, addLevel, addRoom, addWall, lockLevel, setJoinState, splitWall } from './building-operations'
import { architectureToBuilding } from './architecture-to-building'
import { buildingSchema } from './building-schema'
import { wallEndpoints } from './building-geometry'
import type { Architecture } from './project'
import type { Building, Level } from './building'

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

const base = (): Building => architectureToBuilding(rectangle)
const floorId = 'level-0'
const floorOf = (building: Building) => building.levels.find((level) => level.kind === 'floor')!
const valid = (building: Building) => buildingSchema.safeParse(building).success

describe('building operations', () => {
  describe('addWall', () => {
    it('adds a wall between two existing vertices and stays valid', () => {
      const result = addWall(base(), floorId, 'diagonal', 'v0', 'v2')
      const floor = floorOf(result)
      expect(floor.walls.some((wall) => wall.id === 'diagonal')).toBe(true)
      expect(valid(result)).toBe(true)
    })

    it('creates a new vertex endpoint when given a point', () => {
      const result = addWall(base(), floorId, 'stub', 'v1', { id: 'v-new', at: { x: 4000, y: 1500 } })
      const floor = floorOf(result)
      expect(floor.vertices.some((vertex) => vertex.id === 'v-new')).toBe(true)
      expect(floor.walls.find((wall) => wall.id === 'stub')).toMatchObject({ aVertexId: 'v1', bVertexId: 'v-new' })
      expect(valid(result)).toBe(true)
    })

    it('inherits building defaults for type/thickness/height', () => {
      const result = addWall(base(), floorId, 'w-def', 'v0', 'v2')
      const wall = floorOf(result).walls.find((candidate) => candidate.id === 'w-def')!
      expect(wall.thicknessMm).toBe(base().defaults.thicknessMm)
      expect(wall.heightMm).toBe(base().defaults.wallHeightMm)
    })

    it('is a no-op for a duplicate wall id or zero-length wall', () => {
      const building = base()
      expect(addWall(building, floorId, 'w0', 'v0', 'v2')).toBe(building) // w0 already exists
      expect(addWall(building, floorId, 'loop', 'v1', 'v1')).toBe(building) // same vertex
      expect(addWall(building, 'ghost-level', 'x', 'v0', 'v2')).toBe(building)
    })
  })

  describe('splitWall', () => {
    it('splits a wall into two halves that meet at a new vertex', () => {
      const before = base()
      const originalWall = floorOf(before).walls[0]
      const { a, b } = wallEndpoints(floorOf(before), originalWall)
      const result = splitWall(before, floorId, originalWall.id, 'v-split', 'w-split')
      const floor = floorOf(result)

      expect(floor.vertices.find((vertex) => vertex.id === 'v-split')).toMatchObject({ xMm: (a.x + b.x) / 2, yMm: (a.y + b.y) / 2 })
      const first = floor.walls.find((wall) => wall.id === originalWall.id)!
      const second = floor.walls.find((wall) => wall.id === 'w-split')!
      expect(first.bVertexId).toBe('v-split')
      expect(second.aVertexId).toBe('v-split')
      expect(second.bVertexId).toBe(originalWall.bVertexId)
      expect(valid(result)).toBe(true)
    })

    it('keeps every room loop closed by inserting the new wall after the split one', () => {
      const before = base()
      const originalWall = floorOf(before).walls[0]
      const result = splitWall(before, floorId, originalWall.id, 'v-split', 'w-split')
      const room = floorOf(result).rooms[0]
      const originalIndex = room.wallLoopIds.indexOf(originalWall.id)
      expect(room.wallLoopIds[originalIndex + 1]).toBe('w-split')
      // The room now has one more boundary wall than before, still valid.
      expect(room.wallLoopIds).toHaveLength(floorOf(before).rooms[0].wallLoopIds.length + 1)
      expect(valid(result)).toBe(true)
    })

    it('places the split at an explicit point when given', () => {
      const result = splitWall(base(), floorId, 'w0', 'v-split', 'w-split', { x: 1000, y: 0 })
      expect(floorOf(result).vertices.find((vertex) => vertex.id === 'v-split')).toMatchObject({ xMm: 1000, yMm: 0 })
    })

    it('is a no-op for an unknown wall or colliding ids', () => {
      const building = base()
      expect(splitWall(building, floorId, 'ghost', 'v-x', 'w-x')).toBe(building)
      expect(splitWall(building, floorId, 'w0', 'v0', 'w-x')).toBe(building) // vertex id already exists
      expect(splitWall(building, floorId, 'w0', 'v-x', 'w1')).toBe(building) // wall id already exists
    })
  })

  describe('setJoinState', () => {
    it('sets the join state at the requested end', () => {
      const result = setJoinState(base(), floorId, 'w0', 'b', 'independent')
      expect(floorOf(result).walls.find((wall) => wall.id === 'w0')).toMatchObject({ joinA: 'rigid', joinB: 'independent' })
      expect(valid(result)).toBe(true)
    })
  })

  describe('addRoom', () => {
    it('adds a room from a valid wall loop', () => {
      // Give the base a second room: split the rectangle isn't needed — reuse all four walls
      // under a new id after removing the auto-migrated room to avoid duplicate coverage.
      const walls = floorOf(base()).walls.map((wall) => wall.id)
      const result = addRoom(base(), floorId, { id: 'room-extra', name: 'Extra', wallLoopIds: walls })
      expect(floorOf(result).rooms.some((room) => room.id === 'room-extra')).toBe(true)
      expect(valid(result)).toBe(true)
    })

    it('rejects a loop under three walls or referencing a missing wall', () => {
      const building = base()
      expect(addRoom(building, floorId, { id: 'r', name: 'R', wallLoopIds: ['w0', 'w1'] })).toBe(building)
      expect(addRoom(building, floorId, { id: 'r', name: 'R', wallLoopIds: ['w0', 'w1', 'ghost'] })).toBe(building)
    })
  })

  describe('addDivider', () => {
    it('adds an open-plan divider between two existing vertices', () => {
      const result = addDivider(base(), floorId, { id: 'd1', aVertexId: 'v0', bVertexId: 'v2', label: 'Open plan' })
      expect(floorOf(result).dividers.some((divider) => divider.id === 'd1')).toBe(true)
      expect(valid(result)).toBe(true)
    })

    it('rejects a divider on a missing or identical vertex', () => {
      const building = base()
      expect(addDivider(building, floorId, { id: 'd', aVertexId: 'v0', bVertexId: 'ghost' })).toBe(building)
      expect(addDivider(building, floorId, { id: 'd', aVertexId: 'v0', bVertexId: 'v0' })).toBe(building)
    })
  })

  describe('addLevel', () => {
    it('adds a blank floor level', () => {
      const result = addLevel(base(), { id: 'level-1', name: 'Level 1', elevationMm: 2600, heightMm: 2600, slabThicknessMm: 150 })
      const level = result.levels.find((candidate) => candidate.id === 'level-1')!
      expect(level.walls).toHaveLength(0)
      expect(level.rooms).toHaveLength(0)
      expect(valid(result)).toBe(true)
    })

    it('copies a floor and links the copy to its source, with re-mapped ids', () => {
      const result = addLevel(base(), { id: 'level-1', name: 'Level 1', elevationMm: 2600, heightMm: 2600, slabThicknessMm: 150 }, floorId)
      const source = floorOf(base())
      const copy = result.levels.find((candidate) => candidate.id === 'level-1')! as Level
      expect(copy.walls).toHaveLength(source.walls.length)
      expect(copy.linkedFromLevelId).toBe(floorId)
      // Ids are prefixed so they stay unique within their own level and resolve internally.
      expect(copy.walls.every((wall) => wall.id.startsWith('level-1:'))).toBe(true)
      expect(copy.walls.every((wall) => copy.vertices.some((vertex) => vertex.id === wall.aVertexId))).toBe(true)
      expect(valid(result)).toBe(true)
    })

    it('is a no-op for a duplicate level id', () => {
      const building = base()
      expect(addLevel(building, { id: floorId, name: 'dupe', elevationMm: 0, heightMm: 2600, slabThicknessMm: 150 })).toBe(building)
    })
  })

  describe('lockLevel', () => {
    it('breaks the live link and appends a structural note', () => {
      // Copy a floor (which is linked), then lock it.
      const withCopy = addLevel(base(), { id: 'level-1', name: 'Level 1', elevationMm: 2600, heightMm: 2600, slabThicknessMm: 150 }, floorId)
      const locked = lockLevel(withCopy, 'level-1', { id: 'note-1', message: 'Level 1 diverges from Level 0 — needs structural review', createdAt: '2026-09-28T00:00:00.000Z' })
      const level = locked.levels.find((candidate) => candidate.id === 'level-1')!
      expect(level.locked).toBe(true)
      expect(level.linkedFromLevelId).toBeUndefined()
      expect(level.structuralNotes).toHaveLength(1)
      expect(valid(locked)).toBe(true)
    })
  })
})
