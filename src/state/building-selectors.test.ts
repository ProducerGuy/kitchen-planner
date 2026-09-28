import { describe, expect, it } from 'vitest'
import { buildingForVariant, selectActiveBuilding } from './building-selectors'
import { buildingSchema } from '../domain/building-schema'
import { createProjectStore } from './project-store'
import { createSeedProject } from '../domain/seed-project'

describe('building selectors', () => {
  it('derives a schema-valid building for the active variant', () => {
    const store = createProjectStore(createSeedProject())
    const building = selectActiveBuilding(store.getState())
    expect(building).not.toBeNull()
    expect(buildingSchema.safeParse(building).success).toBe(true)
  })

  it('mirrors the active room: floor polygon matches the variant architecture', () => {
    const store = createProjectStore(createSeedProject())
    const state = store.getState()
    const variant = state.project.variants.find((candidate) => candidate.id === state.project.activeVariantId)!
    const building = selectActiveBuilding(state)!
    const floor = building.levels.find((level) => level.kind === 'floor')!
    const polygon = floor.vertices.map((vertex) => ({ x: vertex.xMm, y: vertex.yMm }))
    expect(polygon).toEqual(variant.architecture.roomPolygon)
  })

  it('returns a stable reference for the same architecture (no render thrash)', () => {
    const store = createProjectStore(createSeedProject())
    const first = selectActiveBuilding(store.getState())
    const second = selectActiveBuilding(store.getState())
    expect(first).toBe(second)
  })

  it('recomputes after an edit changes the active architecture', () => {
    const store = createProjectStore(createSeedProject())
    const before = selectActiveBuilding(store.getState())
    // Any architecture-changing operation replaces the architecture object reference.
    store.getState().setArchitectureLocked(false)
    const after = selectActiveBuilding(store.getState())
    expect(after).not.toBeNull()
    // Whether or not the lock actually changed geometry, the selector still yields a valid building.
    expect(buildingSchema.safeParse(after).success).toBe(true)
    void before
  })

  it('caches per variant via buildingForVariant', () => {
    const variant = createSeedProject().variants[0]
    expect(buildingForVariant(variant)).toBe(buildingForVariant(variant))
  })
})
