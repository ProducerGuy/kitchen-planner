import type { Level, Room, Vertex, Wall, WallOpening } from './building'
import type { PointMm } from './project'

/**
 * Pure geometry helpers for the building graph. These are the primitives the migration,
 * coupling engine, editor, and 3D scene all read through, so world positions are computed
 * one canonical way. Millimetre-native; no rendering, no React.
 */

export const vertexMap = (level: Level): Map<string, Vertex> =>
  new Map(level.vertices.map((vertex) => [vertex.id, vertex]))

/** The two endpoints of a wall in world coordinates (`a` = start vertex, `b` = end vertex). */
export function wallEndpoints(level: Level, wall: Wall, vertices = vertexMap(level)): { a: PointMm; b: PointMm } {
  const a = vertices.get(wall.aVertexId)
  const b = vertices.get(wall.bVertexId)
  if (!a || !b) throw new Error(`Wall ${wall.id} references a vertex missing from level ${level.id}`)
  return { a: { x: a.xMm, y: a.yMm }, b: { x: b.xMm, y: b.yMm } }
}

/** Length of a wall along its centreline. */
export function wallLengthMm(a: PointMm, b: PointMm): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/**
 * World endpoints of an opening, measured `offsetMm` from the wall's start vertex `a`
 * along the a→b direction. Mirrors the kitchen model's `architectureOpeningEnds` so a
 * migrated opening renders in exactly the same place.
 */
export function wallOpeningWorldEnds(
  a: PointMm,
  b: PointMm,
  opening: Pick<WallOpening, 'offsetMm' | 'widthMm'>,
): { start: PointMm; end: PointMm } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy) || 1
  const at = (distanceMm: number): PointMm => ({ x: a.x + (dx / length) * distanceMm, y: a.y + (dy / length) * distanceMm })
  return { start: at(opening.offsetMm), end: at(opening.offsetMm + opening.widthMm) }
}

/** Axis-aligned bounds of every vertex on a level. */
export function levelBoundsMm(level: Level): { minX: number; minY: number; maxX: number; maxY: number; widthMm: number; depthMm: number } {
  if (level.vertices.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0, widthMm: 0, depthMm: 0 }
  const xs = level.vertices.map((vertex) => vertex.xMm)
  const ys = level.vertices.map((vertex) => vertex.yMm)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const maxX = Math.max(...xs)
  const maxY = Math.max(...ys)
  return { minX, minY, maxX, maxY, widthMm: maxX - minX, depthMm: maxY - minY }
}

/**
 * Ordered polygon of a room, walking its `wallLoopIds` and chaining shared vertices.
 * Assumes consecutive walls in the loop share a vertex (the invariant the migration and
 * editor maintain). Returns the vertices in traversal order.
 */
export function roomPolygon(level: Level, room: Room, vertices = vertexMap(level)): PointMm[] {
  const wallById = new Map(level.walls.map((wall) => [wall.id, wall]))
  const walls = room.wallLoopIds.map((id) => wallById.get(id)).filter((wall): wall is Wall => wall !== undefined)
  if (walls.length === 0) return []
  const asPoint = (vertexId: string): PointMm => {
    const vertex = vertices.get(vertexId)
    if (!vertex) throw new Error(`Room ${room.id} references vertex ${vertexId} missing from level ${level.id}`)
    return { x: vertex.xMm, y: vertex.yMm }
  }
  // Seed the walk with the endpoint of wall 0 that is NOT shared with wall 1, so the first
  // vertex we emit is the true start of the loop.
  const first = walls[0]
  const second = walls[1] ?? walls[0]
  const secondEnds = new Set([second.aVertexId, second.bVertexId])
  let previousVertexId = secondEnds.has(first.aVertexId) && !secondEnds.has(first.bVertexId) ? first.bVertexId : first.aVertexId
  const points: PointMm[] = [asPoint(previousVertexId)]
  for (const wall of walls) {
    const nextVertexId = wall.aVertexId === previousVertexId ? wall.bVertexId : wall.aVertexId
    points.push(asPoint(nextVertexId))
    previousVertexId = nextVertexId
  }
  // The walk closes back onto the starting vertex; drop the duplicate closing point.
  if (points.length > 1) {
    const head = points[0]
    const tail = points[points.length - 1]
    if (Math.hypot(head.x - tail.x, head.y - tail.y) < 1e-6) points.pop()
  }
  return points
}
