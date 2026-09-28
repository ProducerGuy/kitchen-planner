import type { Level } from '../../domain/building'
import { roomPolygon, vertexMap, wallEndpoints, wallOpeningWorldEnds } from '../../domain/building-geometry'
import type { ViewTransform } from './building-view-geometry'

/**
 * Turns a building level plus a view transform into flat, screen-ready primitives for the
 * canvas: room polygons (Konva flat point arrays) with a centred label, walls stroked by their
 * real thickness, openings as marks along their wall, and vertex dots. Pure and DOM-free, so the
 * whole geometry-to-pixels mapping is unit-tested without rendering.
 */

const MIN_WALL_PX = 2
const MIN_OPENING_PX = 3

export interface RoomView {
  id: string
  points: number[]
  label?: { x: number; y: number; text: string }
}

export interface WallView {
  id: string
  points: number[]
  strokeWidth: number
}

export interface OpeningView {
  id: string
  points: number[]
  strokeWidth: number
}

export interface VertexView {
  id: string
  x: number
  y: number
}

export interface BuildingViewGeometry {
  rooms: RoomView[]
  walls: WallView[]
  openings: OpeningView[]
  vertices: VertexView[]
}

export function computeViewGeometry(level: Level, transform: ViewTransform): BuildingViewGeometry {
  const vertices = vertexMap(level)

  const rooms: RoomView[] = level.rooms.map((room) => {
    const polygon = roomPolygon(level, room, vertices)
    const screen = polygon.map((point) => transform.toScreen(point))
    const points = screen.flatMap((point) => [point.x, point.y])
    const label = screen.length
      ? {
          x: screen.reduce((sum, point) => sum + point.x, 0) / screen.length,
          y: screen.reduce((sum, point) => sum + point.y, 0) / screen.length,
          text: room.name,
        }
      : undefined
    return label ? { id: room.id, points, label } : { id: room.id, points }
  })

  const walls: WallView[] = level.walls.map((wall) => {
    const { a, b } = wallEndpoints(level, wall, vertices)
    const start = transform.toScreen(a)
    const end = transform.toScreen(b)
    return {
      id: wall.id,
      points: [start.x, start.y, end.x, end.y],
      strokeWidth: Math.max(MIN_WALL_PX, transform.scale(wall.thicknessMm)),
    }
  })

  const openings: OpeningView[] = level.walls.flatMap((wall) => {
    const { a, b } = wallEndpoints(level, wall, vertices)
    return wall.openings.map((opening) => {
      const ends = wallOpeningWorldEnds(a, b, opening)
      const start = transform.toScreen(ends.start)
      const end = transform.toScreen(ends.end)
      return {
        id: opening.id,
        points: [start.x, start.y, end.x, end.y],
        strokeWidth: Math.max(MIN_OPENING_PX, transform.scale(wall.thicknessMm) + 2),
      }
    })
  })

  const vertexViews: VertexView[] = level.vertices.map((vertex) => {
    const screen = transform.toScreen({ x: vertex.xMm, y: vertex.yMm })
    return { id: vertex.id, x: screen.x, y: screen.y }
  })

  return { rooms, walls, openings, vertices: vertexViews }
}
