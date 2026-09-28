import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { architectureToBuilding } from '../../domain/architecture-to-building'
import { createSeedProject } from '../../domain/seed-project'

// Mock react-konva to plain DOM so we can assert what the read-only view renders (the project's
// established canvas-testing pattern).
vi.mock('react-konva', () => ({
  Stage: ({ children }: { children: ReactNode }) => <div data-testid="stage">{children}</div>,
  Layer: ({ children }: { children: ReactNode }) => <div data-testid="layer">{children}</div>,
  Group: ({ children }: { children: ReactNode }) => <div data-testid="group">{children}</div>,
  Line: (props: { points: number[]; strokeWidth?: number }) => <div data-testid="line" data-points={props.points.length} data-stroke={props.strokeWidth} />,
  Circle: () => <div data-testid="circle" />,
  Text: (props: { text: string }) => <div data-testid="text">{props.text}</div>,
}))

import { BuildingCanvas } from './BuildingCanvas'

describe('BuildingCanvas (read-only)', () => {
  beforeAll(() => vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  }))

  const building = architectureToBuilding(createSeedProject().architecture)

  it('renders a stage with the active level id', () => {
    render(<BuildingCanvas building={building} width={800} height={800} />)
    expect(screen.getByTestId('stage')).toBeInTheDocument()
    expect(document.querySelector('.building-canvas')).toHaveAttribute('data-level-id', building.activeLevelId)
  })

  it('renders the room label, a dot per vertex, and lines for walls + openings', () => {
    render(<BuildingCanvas building={building} width={800} height={800} />)
    const floor = building.levels.find((level) => level.kind === 'floor')!
    expect(screen.getByText('Room 1')).toBeInTheDocument()
    expect(screen.getAllByTestId('circle')).toHaveLength(floor.vertices.length)
    // Walls + openings (openings drawn twice: fill + magenta mark) + one room polygon line.
    const openings = floor.walls.reduce((sum, wall) => sum + wall.openings.length, 0)
    expect(screen.getAllByTestId('line').length).toBe(floor.walls.length + openings * 2 + floor.rooms.length)
  })
})
