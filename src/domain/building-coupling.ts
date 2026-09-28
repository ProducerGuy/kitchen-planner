import type { Building, Level, Wall } from './building'
import { roomPolygon, vertexMap } from './building-geometry'
import type { PointMm } from './project'

/**
 * The coupling engine: the pure logic that makes the building "responsive". Moving a shared
 * vertex moves every wall that references it (they hold it by id, so this is automatic),
 * rooms reflow because they are wall loops, and a linked foundation follows the floor's
 * footprint. Also welds near-coincident vertices so an invisible gap can never silently
 * break room/floor detection (requirement R1).
 *
 * Every function is pure — it returns a new object and never mutates its input.
 */

/** Signed-area shoelace magnitude for a polygon, in mm². */
function polygonAreaMm2(polygon: readonly PointMm[]): number {
  let twiceArea = 0
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index]
    const next = polygon[(index + 1) % polygon.length]
    twiceArea += current.x * next.y - next.x * current.y
  }
  return Math.abs(twiceArea) / 2
}

/** Recompute every room's cached polygon and area from its current wall loop. */
export function recomputeRoomGeometry(level: Level): Level {
  const vertices = vertexMap(level)
  return {
    ...level,
    rooms: level.rooms.map((room) => {
      const polygon = roomPolygon(level, room, vertices)
      return { ...room, cachedPoly: polygon, cachedAreaMm2: polygonAreaMm2(polygon) }
    }),
  }
}

/** The outer footprint a foundation should mirror: the floor's single-room boundary for now. */
function floorFootprint(floor: Level): PointMm[] {
  // TODO(multi-room): the footprint is the UNION of all room polygons; single-room today.
  const room = floor.rooms[0]
  return room ? roomPolygon(floor, room) : floor.vertices.map((vertex) => ({ x: vertex.xMm, y: vertex.yMm }))
}

/** Rebuild a linked foundation level so its footprint matches the floor above it. */
function rebuildFoundationFromFloor(foundation: Level, floor: Level): Level {
  const footprint = floorFootprint(floor)
  if (footprint.length < 3) return foundation
  const template = foundation.walls[0]
  const thicknessMm = template?.thicknessMm ?? 300
  const heightMm = template?.heightMm ?? foundation.heightMm
  const vertices = footprint.map((point, index) => ({ id: `f${index}`, xMm: point.x, yMm: point.y }))
  const walls: Wall[] = vertices.map((vertex, index) => ({
    id: `fw${index}`,
    aVertexId: vertex.id,
    bVertexId: vertices[(index + 1) % vertices.length].id,
    thicknessMm,
    heightMm,
    type: 'foundation',
    dimensionRef: 'center',
    joinA: 'rigid',
    joinB: 'rigid',
    openings: [],
  }))
  return { ...foundation, vertices, walls, rooms: [], dividers: [] }
}

/**
 * EXPLICIT, opt-in re-baselining: rebuild every foundation linked to `floorLevelId` so its
 * outline matches that floor's current footprint. This is NOT called automatically on edits
 * (see moveVertex) — the app never asserts structure on its own. It is the user-invoked
 * "reset the foundation baseline to match the plan" action offered in Make it Real mode.
 */
export function syncLinkedFoundations(building: Building, floorLevelId: string): Building {
  const floor = building.levels.find((level) => level.id === floorLevelId)
  if (!floor || floor.kind !== 'floor') return building
  return {
    ...building,
    levels: building.levels.map((level) =>
      level.kind === 'foundation' && level.linkedFromLevelId === floorLevelId
        ? rebuildFoundationFromFloor(level, floor)
        : level),
  }
}

/**
 * Move one vertex to a new position. Walls sharing it follow automatically (they reference
 * it by id) and rooms on the level reflow — this is the sound "extend a wall and the rooms
 * follow" behavior of Dream mode.
 *
 * It deliberately does NOT touch the foundation. A foundation is an editable baseline, not
 * an engineered fact the app may assert; silently mirroring it to the floor footprint breaks
 * on cantilevers, setbacks, and non-bearing walls. Divergence between a floor and its
 * foundation is instead surfaced in Make it Real mode as a flag for attention
 * (see syncLinkedFoundations, kept for explicit opt-in re-baselining only).
 */
export function moveVertex(building: Building, levelId: string, vertexId: string, to: PointMm): Building {
  const targetLevel = building.levels.find((level) => level.id === levelId)
  if (!targetLevel || !targetLevel.vertices.some((vertex) => vertex.id === vertexId)) return building

  const moved: Level = recomputeRoomGeometry({
    ...targetLevel,
    vertices: targetLevel.vertices.map((vertex) => (vertex.id === vertexId ? { ...vertex, xMm: to.x, yMm: to.y } : vertex)),
  })

  return {
    ...building,
    levels: building.levels.map((level) => (level.id === levelId ? moved : level)),
  }
}

/**
 * Weld vertices that sit within `toleranceMm` of each other into one shared vertex, so a
 * gap too small to see can't silently stop a room/floor from being recognised (R1). Walls
 * and dividers are re-pointed to the surviving vertex; any wall that collapses to zero
 * length is dropped and removed from room loops. Pure — returns a new level.
 */
export function weldCoincidentVertices(level: Level, toleranceMm: number): Level {
  const survivors: { id: string; xMm: number; yMm: number }[] = []
  const remap = new Map<string, string>()
  for (const vertex of level.vertices) {
    const match = survivors.find((survivor) => Math.hypot(survivor.xMm - vertex.xMm, survivor.yMm - vertex.yMm) <= toleranceMm)
    if (match) {
      remap.set(vertex.id, match.id)
    } else {
      survivors.push({ id: vertex.id, xMm: vertex.xMm, yMm: vertex.yMm })
      remap.set(vertex.id, vertex.id)
    }
  }
  if (survivors.length === level.vertices.length) return level // nothing to weld

  const resolve = (id: string) => remap.get(id) ?? id
  const droppedWallIds = new Set<string>()
  const walls = level.walls.flatMap((wall) => {
    const aVertexId = resolve(wall.aVertexId)
    const bVertexId = resolve(wall.bVertexId)
    if (aVertexId === bVertexId) {
      droppedWallIds.add(wall.id)
      return []
    }
    return [{ ...wall, aVertexId, bVertexId }]
  })
  const dividers = level.dividers.flatMap((divider) => {
    const aVertexId = resolve(divider.aVertexId)
    const bVertexId = resolve(divider.bVertexId)
    return aVertexId === bVertexId ? [] : [{ ...divider, aVertexId, bVertexId }]
  })
  const rooms = level.rooms.map((room) => ({
    ...room,
    wallLoopIds: room.wallLoopIds.filter((wallId) => !droppedWallIds.has(wallId)),
  }))
  return recomputeRoomGeometry({ ...level, vertices: survivors, walls, dividers, rooms })
}
