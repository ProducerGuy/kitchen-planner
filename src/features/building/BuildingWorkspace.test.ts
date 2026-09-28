import { describe, expect, it } from 'vitest'
import { commitVertexMove } from './commit-vertex-move'
import { selectActiveBuilding } from '../../state/building-selectors'
import { createProjectStore } from '../../state/project-store'
import { createSeedProject } from '../../domain/seed-project'
import { projectSchema } from '../../domain/project-schema'

/**
 * The 6.3 drag-to-persist data flow, tested at the store level (no DOM): move a corner ->
 * building reflows -> converts back to architecture -> persists on the active variant, and the
 * project stays schema-valid. This is what "drag a wall and the room follows" does under the hood.
 */
describe('commitVertexMove', () => {
  it('moves a corner and persists the new geometry onto the active variant', () => {
    const store = createProjectStore(createSeedProject())
    const before = selectActiveBuilding(store.getState())!
    const floor = before.levels.find((level) => level.kind === 'floor')!
    const vertex = floor.vertices[0]

    const target = { x: vertex.xMm + 500, y: vertex.yMm }
    expect(commitVertexMove(store, vertex.id, target)).toBe(true)

    const after = selectActiveBuilding(store.getState())!
    const movedFloor = after.levels.find((level) => level.kind === 'floor')!
    const movedVertex = movedFloor.vertices.find((candidate) => candidate.id === vertex.id)!
    expect(movedVertex.xMm).toBeCloseTo(target.x, 3)
    expect(movedVertex.yMm).toBeCloseTo(target.y, 3)
  })

  it('keeps the project schema-valid after the move', () => {
    const store = createProjectStore(createSeedProject())
    const building = selectActiveBuilding(store.getState())!
    const vertexId = building.levels.find((level) => level.kind === 'floor')!.vertices[1].id
    commitVertexMove(store, vertexId, { x: 4200, y: 100 })
    expect(projectSchema.safeParse(store.getState().project).success).toBe(true)
  })

  it('advances the revision and is undoable (nothing lost)', () => {
    const store = createProjectStore(createSeedProject())
    const startRevision = store.getState().revision
    const startPolygon = structuredClone(store.getState().project.variants[0].architecture.roomPolygon)
    const vertexId = selectActiveBuilding(store.getState())!.levels.find((level) => level.kind === 'floor')!.vertices[0].id

    commitVertexMove(store, vertexId, { x: 1000, y: 0 })
    expect(store.getState().revision).toBeGreaterThan(startRevision)

    store.getState().undo()
    expect(store.getState().project.variants[0].architecture.roomPolygon).toEqual(startPolygon)
  })
})
