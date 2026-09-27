import type { Building, Level, Vertex, Wall, WallOpening } from './building'
import { roomPolygon, wallOpeningWorldEnds } from './building-geometry'
import { architectureOpeningEnds } from './opening-geometry'
import type { Architecture, Opening, PointMm } from './project'

/**
 * Loss-checked translation between the single-room kitchen `Architecture` (schema v4) and
 * the multi-level building graph (v5). This is the Phase 1 migration seed: forward for the
 * one-time upgrade, reverse for a compatibility/fallback path and to prove the round-trip
 * renders identically. See docs/home-planner/phase-1-house-model.md.
 *
 * Openings are re-anchored by their real-world position, not their stored `wall` enum,
 * because the seed kitchen positions openings against a bounding box rather than the actual
 * (jagged) polygon edges. Getting this right is what keeps every door and window in place.
 */

const DEFAULT_EXTERIOR_THICKNESS_MM = 200
const DEFAULT_INTERIOR_THICKNESS_MM = 100
const DEFAULT_FOUNDATION_THICKNESS_MM = 300
const DEFAULT_SLAB_THICKNESS_MM = 150
const FOUNDATION_HEIGHT_MM = 300

export const FLOOR_LEVEL_ID = 'level-0'
export const FOUNDATION_LEVEL_ID = 'foundation'
const MIGRATED_ROOM_ID = 'room-1'

/** Drop a trailing point that merely closes the polygon back onto the first vertex. */
function openPolygon(polygon: readonly PointMm[]): PointMm[] {
  const points = polygon.map((point) => ({ x: point.x, y: point.y }))
  if (points.length > 1) {
    const head = points[0]
    const tail = points[points.length - 1]
    if (Math.hypot(head.x - tail.x, head.y - tail.y) < 1e-6) points.pop()
  }
  return points
}

/** Project `p` onto segment a→b: unclamped parameter `t` and clamped perpendicular distance. */
function projectOntoEdge(a: PointMm, b: PointMm, p: PointMm): { t: number; distance: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy || 1
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared
  const clamped = Math.max(0, Math.min(1, t))
  const projected = { x: a.x + dx * clamped, y: a.y + dy * clamped }
  return { t, distance: Math.hypot(p.x - projected.x, p.y - projected.y) }
}

/**
 * Find which polygon edge (wall) an opening lies on, and its offset/width measured from
 * that wall's start vertex. Chooses the edge whose farthest endpoint distance is smallest,
 * so an opening always lands on its true wall even through the bounding-box fallback.
 */
function anchorOpeningToWall(
  polygon: readonly PointMm[],
  ends: { start: PointMm; end: PointMm },
): { wallIndex: number; offsetMm: number; widthMm: number } {
  let best = { wallIndex: 0, score: Number.POSITIVE_INFINITY, offsetStart: 0, offsetEnd: 0 }
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]
    const b = polygon[(index + 1) % polygon.length]
    const edgeLength = Math.hypot(b.x - a.x, b.y - a.y)
    const projStart = projectOntoEdge(a, b, ends.start)
    const projEnd = projectOntoEdge(a, b, ends.end)
    const score = Math.max(projStart.distance, projEnd.distance)
    if (score < best.score) {
      best = { wallIndex: index, score, offsetStart: projStart.t * edgeLength, offsetEnd: projEnd.t * edgeLength }
    }
  }
  const offsetMm = Math.min(best.offsetStart, best.offsetEnd)
  const widthMm = Math.abs(best.offsetEnd - best.offsetStart)
  return { wallIndex: best.wallIndex, offsetMm, widthMm }
}

function migrateOpening(
  wall: Wall,
  a: PointMm,
  b: PointMm,
  offsetMm: number,
  source: Opening,
  originalEnds: { start: PointMm; end: PointMm },
): WallOpening {
  const opening: WallOpening = {
    id: source.id,
    label: source.label,
    kind: source.kind,
    offsetMm,
    widthMm: source.widthMm,
    sillHeightMm: source.sillHeightMm,
    heightMm: source.heightMm,
    doorType: source.doorType,
    swingDirection: source.swingDirection,
    swingDepthMm: source.swingDepthMm,
    flow: source.flow,
  }
  if (source.swingHinge !== undefined) {
    // The original hinge is a fixed world point; map it to whichever wall end it sits on so
    // the door swing is preserved even when the polygon edge runs opposite the old segment.
    const originalHinge = source.swingHinge === 'end' ? originalEnds.end : originalEnds.start
    const migratedEnds = wallOpeningWorldEnds(a, b, opening)
    const toStart = Math.hypot(originalHinge.x - migratedEnds.start.x, originalHinge.y - migratedEnds.start.y)
    const toEnd = Math.hypot(originalHinge.x - migratedEnds.end.x, originalHinge.y - migratedEnds.end.y)
    opening.swingHinge = toEnd < toStart ? 'end' : 'start'
  }
  return opening
}

function boundaryWalls(vertices: Vertex[], type: Wall['type'], thicknessMm: number, heightMm: number, idPrefix: string): Wall[] {
  return vertices.map((vertex, index) => ({
    id: `${idPrefix}${index}`,
    aVertexId: vertex.id,
    bVertexId: vertices[(index + 1) % vertices.length].id,
    thicknessMm,
    heightMm,
    type,
    dimensionRef: type === 'foundation' ? 'center' : 'inside',
    joinA: 'rigid',
    joinB: 'rigid',
    openings: [],
  }))
}

/** Convert a single-room `Architecture` into a building with a floor level and a linked foundation. */
export function architectureToBuilding(architecture: Architecture): Building {
  const polygon = openPolygon(architecture.roomPolygon)
  const vertices: Vertex[] = polygon.map((point, index) => ({ id: `v${index}`, xMm: point.x, yMm: point.y }))
  const walls = boundaryWalls(vertices, 'exterior', DEFAULT_EXTERIOR_THICKNESS_MM, architecture.wallHeightMm, 'w')

  for (const source of architecture.openings) {
    const ends = architectureOpeningEnds(architecture, source)
    const { wallIndex, offsetMm } = anchorOpeningToWall(polygon, ends)
    const wall = walls[wallIndex]
    const a = polygon[wallIndex]
    const b = polygon[(wallIndex + 1) % polygon.length]
    wall.openings.push(migrateOpening(wall, a, b, offsetMm, source, ends))
  }

  const floor: Level = {
    id: FLOOR_LEVEL_ID,
    name: 'Ground floor',
    kind: 'floor',
    elevationMm: 0,
    heightMm: architecture.wallHeightMm,
    slabThicknessMm: DEFAULT_SLAB_THICKNESS_MM,
    vertices,
    walls,
    rooms: [{ id: MIGRATED_ROOM_ID, name: 'Room 1', wallLoopIds: walls.map((wall) => wall.id) }],
    dividers: [],
    pillars: structuredClone(architecture.pillars),
    zones: structuredClone(architecture.storageZones),
    locked: architecture.locked,
    structuralNotes: [],
  }

  const foundationVertices: Vertex[] = polygon.map((point, index) => ({ id: `f${index}`, xMm: point.x, yMm: point.y }))
  const foundation: Level = {
    id: FOUNDATION_LEVEL_ID,
    name: 'Foundation',
    kind: 'foundation',
    elevationMm: -FOUNDATION_HEIGHT_MM,
    heightMm: FOUNDATION_HEIGHT_MM,
    slabThicknessMm: DEFAULT_FOUNDATION_THICKNESS_MM,
    vertices: foundationVertices,
    walls: boundaryWalls(foundationVertices, 'foundation', DEFAULT_FOUNDATION_THICKNESS_MM, FOUNDATION_HEIGHT_MM, 'fw'),
    rooms: [],
    dividers: [],
    pillars: [],
    zones: [],
    linkedFromLevelId: FLOOR_LEVEL_ID,
    locked: architecture.locked,
    structuralNotes: [],
  }

  return {
    levels: [foundation, floor],
    activeLevelId: FLOOR_LEVEL_ID,
    defaults: { wallType: 'interior', wallHeightMm: architecture.wallHeightMm, thicknessMm: DEFAULT_INTERIOR_THICKNESS_MM },
  }
}

const dominantWallEnum = (a: PointMm, b: PointMm, center: PointMm): Opening['wall'] => {
  const midX = (a.x + b.x) / 2
  const midY = (a.y + b.y) / 2
  if (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) return midY <= center.y ? 'top' : 'bottom'
  return midX <= center.x ? 'left' : 'right'
}

/**
 * Reconstruct a single-room `Architecture` from a building's floor level. Openings are
 * emitted with an explicit `segmentIndex` so they resolve to the same wall and world
 * position they held before migration (segmentIndex takes precedence over the `wall` enum).
 */
export function buildingToArchitecture(building: Building): Architecture {
  const floor = building.levels.find((level) => level.id === building.activeLevelId && level.kind === 'floor')
    ?? building.levels.find((level) => level.kind === 'floor')
  if (!floor) throw new Error('Building has no floor level to convert back to architecture')
  const room = floor.rooms[0]
  if (!room) throw new Error('Floor level has no room to convert back to architecture')

  const polygon = roomPolygon(floor, room)
  const wallById = new Map(floor.walls.map((wall) => [wall.id, wall]))
  const center = {
    x: polygon.reduce((sum, point) => sum + point.x, 0) / Math.max(1, polygon.length),
    y: polygon.reduce((sum, point) => sum + point.y, 0) / Math.max(1, polygon.length),
  }

  const openings: Opening[] = room.wallLoopIds.flatMap((wallId, segmentIndex) => {
    const wall = wallById.get(wallId)
    if (!wall) return []
    const a = polygon[segmentIndex]
    const b = polygon[(segmentIndex + 1) % polygon.length]
    return wall.openings.map((opening) => ({
      id: opening.id,
      label: opening.label,
      kind: opening.kind,
      wall: dominantWallEnum(a, b, center),
      segmentIndex,
      offsetMm: opening.offsetMm,
      widthMm: opening.widthMm,
      sillHeightMm: opening.sillHeightMm,
      heightMm: opening.heightMm,
      flow: opening.flow,
      doorType: opening.doorType,
      swingDepthMm: opening.swingDepthMm,
      swingHinge: opening.swingHinge,
      swingDirection: opening.swingDirection,
    }))
  })

  const xs = polygon.map((point) => point.x)
  const ys = polygon.map((point) => point.y)
  return {
    widthMm: Math.max(...xs) - Math.min(...xs),
    depthMm: Math.max(...ys) - Math.min(...ys),
    wallHeightMm: floor.heightMm,
    roomPolygon: polygon,
    openings,
    pillars: structuredClone(floor.pillars),
    storageZones: structuredClone(floor.zones),
    locked: floor.locked,
  }
}
