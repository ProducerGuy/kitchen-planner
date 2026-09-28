import { useLayoutEffect, useRef, useState } from 'react'
import { Circle, Group, Layer, Line, Stage, Text } from 'react-konva'
import type { Building, Level } from '../../domain/building'
import { levelBoundsMm } from '../../domain/building-geometry'
import { computeViewGeometry } from './building-view-model'
import { computeViewTransform } from './building-view-geometry'

/**
 * Read-only 2D render of one building level (Phase 1, Step 6.2): rooms as filled polygons,
 * walls stroked by thickness, openings marked along their wall, and vertices as dots. No
 * interaction yet — dragging arrives in 6.3. Kept as a self-contained view beside the kitchen
 * PlanCanvas so the working editor is never disturbed.
 */

const COLORS = {
  room: 'rgba(202, 78, 142, 0.06)',
  roomStroke: 'rgba(12, 30, 3, 0.18)',
  wall: '#0c1e03',
  opening: '#fbfaf5',
  openingStroke: '#ca4e8e',
  vertex: '#1b3a36',
  label: '#1b3a36',
}

type Props = {
  building: Building
  levelId?: string
  width?: number
  height?: number
}

function activeLevel(building: Building, levelId?: string): Level {
  return building.levels.find((level) => level.id === (levelId ?? building.activeLevelId))
    ?? building.levels.find((level) => level.kind === 'floor')
    ?? building.levels[0]
}

export function BuildingCanvas({ building, levelId, width, height }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState({ width: width ?? 740, height: height ?? 720 })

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
  const level = activeLevel(building, levelId)
  const bounds = levelBoundsMm(level)
  const transform = computeViewTransform(bounds, size)
  const view = computeViewGeometry(level, transform)

  return (
    <div ref={containerRef} className="building-canvas" data-level-id={level.id} style={{ width: '100%', height: '100%' }}>
      <Stage width={size.width} height={size.height}>
        <Layer listening={false}>
          {view.rooms.map((room) => (
            <Group key={room.id}>
              <Line points={room.points} closed fill={COLORS.room} stroke={COLORS.roomStroke} strokeWidth={1} />
              {room.label && <Text x={room.label.x} y={room.label.y} text={room.label.text} fontSize={13} fill={COLORS.label} align="center" />}
            </Group>
          ))}
          {view.walls.map((wall) => (
            <Line key={wall.id} points={wall.points} stroke={COLORS.wall} strokeWidth={wall.strokeWidth} lineCap="round" />
          ))}
          {view.openings.map((opening) => (
            <Line key={opening.id} points={opening.points} stroke={COLORS.opening} strokeWidth={opening.strokeWidth} lineCap="butt" />
          ))}
          {view.openings.map((opening) => (
            <Line key={`${opening.id}-mark`} points={opening.points} stroke={COLORS.openingStroke} strokeWidth={1.5} lineCap="butt" />
          ))}
          {view.vertices.map((vertex) => (
            <Circle key={vertex.id} x={vertex.x} y={vertex.y} radius={3} fill={COLORS.vertex} />
          ))}
        </Layer>
      </Stage>
    </div>
  )
}
