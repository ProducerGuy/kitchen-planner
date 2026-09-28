import { useLayoutEffect, useRef, useState } from 'react'
import { Circle, Group, Layer, Line, Stage, Text } from 'react-konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import type { Building, Level } from '../../domain/building'
import { levelBoundsMm } from '../../domain/building-geometry'
import { moveVertex } from '../../domain/building-coupling'
import type { PointMm } from '../../domain/project'
import { computeViewGeometry } from './building-view-model'
import { computeViewTransform } from './building-view-geometry'

/**
 * 2D render of one building level. Rooms are filled polygons, walls stroked by thickness,
 * openings marked along their wall, vertices shown as dots. When `onMoveVertex` is provided the
 * corner dots become draggable: the room reflows live during the drag (via the coupling engine's
 * moveVertex), and the final position is committed on release. With no handler it stays read-only.
 * Kept beside the kitchen PlanCanvas so the working editor is never disturbed.
 */

const COLORS = {
  room: 'rgba(202, 78, 142, 0.06)',
  roomStroke: 'rgba(12, 30, 3, 0.18)',
  wall: '#0c1e03',
  opening: '#fbfaf5',
  openingStroke: '#ca4e8e',
  vertex: '#1b3a36',
  vertexActive: '#ca4e8e',
  label: '#1b3a36',
}

const VERTEX_RADIUS = 6

type Props = {
  building: Building
  levelId?: string
  width?: number
  height?: number
  snapMm?: number
  /** When provided, corner dots are draggable and this commits the final world position. */
  onMoveVertex?(vertexId: string, point: PointMm): void
}

function activeLevel(building: Building, levelId?: string): Level {
  return building.levels.find((level) => level.id === (levelId ?? building.activeLevelId))
    ?? building.levels.find((level) => level.kind === 'floor')
    ?? building.levels[0]
}

const snap = (value: number, interval: number) => (interval > 0 ? Math.round(value / interval) * interval : value)

export function BuildingCanvas({ building, levelId, width, height, snapMm = 100, onMoveVertex }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState({ width: width ?? 740, height: height ?? 720 })
  // While dragging a corner, hold a locally-reflowed building so rooms follow live.
  const [dragBuilding, setDragBuilding] = useState<Building | null>(null)
  const [activeVertexId, setActiveVertexId] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (width && height) return
    const element = containerRef.current
    if (!element) return
    const update = () => setMeasured({ width: element.clientWidth || 360, height: element.clientHeight || 560 })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [width, height])

  const size = { width: width ?? measured.width, height: height ?? measured.height }
  const source = dragBuilding ?? building
  const level = activeLevel(source, levelId)
  // Frame using the committed building so the view doesn't rescale mid-drag.
  const bounds = levelBoundsMm(activeLevel(building, levelId))
  const transform = computeViewTransform(bounds, size)
  const view = computeViewGeometry(level, transform)
  const interactive = Boolean(onMoveVertex)

  const dragTo = (event: KonvaEventObject<DragEvent>): PointMm => {
    const node = event.target
    const world = transform.toWorld(node.x(), node.y())
    return { x: Math.max(0, snap(world.x, snapMm)), y: Math.max(0, snap(world.y, snapMm)) }
  }

  return (
    <div ref={containerRef} className="building-canvas" data-level-id={level.id} style={{ width: '100%', height: '100%' }}>
      <Stage width={size.width} height={size.height}>
        <Layer listening={interactive}>
          {view.rooms.map((room) => (
            <Group key={room.id}>
              <Line points={room.points} closed fill={COLORS.room} stroke={COLORS.roomStroke} strokeWidth={1} listening={false} />
              {room.label && <Text x={room.label.x} y={room.label.y} text={room.label.text} fontSize={13} fill={COLORS.label} align="center" listening={false} />}
            </Group>
          ))}
          {view.walls.map((wall) => (
            <Line key={wall.id} points={wall.points} stroke={COLORS.wall} strokeWidth={wall.strokeWidth} lineCap="round" listening={false} />
          ))}
          {view.openings.map((opening) => (
            <Line key={opening.id} points={opening.points} stroke={COLORS.opening} strokeWidth={opening.strokeWidth} lineCap="butt" listening={false} />
          ))}
          {view.openings.map((opening) => (
            <Line key={`${opening.id}-mark`} points={opening.points} stroke={COLORS.openingStroke} strokeWidth={1.5} lineCap="butt" listening={false} />
          ))}
          {view.vertices.map((vertex) => (
            <Circle
              key={vertex.id}
              x={vertex.x}
              y={vertex.y}
              radius={activeVertexId === vertex.id ? VERTEX_RADIUS + 2 : VERTEX_RADIUS}
              fill={activeVertexId === vertex.id ? COLORS.vertexActive : COLORS.vertex}
              draggable={interactive}
              hitStrokeWidth={22}
              onDragStart={interactive ? () => setActiveVertexId(vertex.id) : undefined}
              onDragMove={interactive ? (event) => {
                const point = dragTo(event)
                event.target.position(transform.toScreen(point))
                setDragBuilding(moveVertex(building, level.id, vertex.id, point))
              } : undefined}
              onDragEnd={interactive ? (event) => {
                const point = dragTo(event)
                setDragBuilding(null)
                setActiveVertexId(null)
                onMoveVertex?.(vertex.id, point)
              } : undefined}
            />
          ))}
        </Layer>
      </Stage>
    </div>
  )
}
