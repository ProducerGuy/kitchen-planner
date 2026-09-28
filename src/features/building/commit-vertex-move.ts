import type { ProjectStore } from '../../state/project-store'
import { selectActiveBuilding } from '../../state/building-selectors'
import { moveVertex } from '../../domain/building-coupling'
import { buildingToArchitecture } from '../../domain/architecture-to-building'
import type { PointMm } from '../../domain/project'

/**
 * Commit a building-view corner drag back through the SAME source of truth as the kitchen
 * editor: move a vertex -> reflow via the coupling engine -> convert the (still single-room)
 * building back to Architecture -> persist onto the active variant. No schema change yet;
 * multi-room persistence arrives when "add room" needs it.
 */
export function commitVertexMove(store: ProjectStore, vertexId: string, point: PointMm): boolean {
  const building = selectActiveBuilding(store.getState())
  if (!building) return false
  const moved = moveVertex(building, building.activeLevelId, vertexId, point)
  const architecture = buildingToArchitecture(moved)
  const activeVariantId = store.getState().project.activeVariantId
  const result = store.getState().patchProject((project) => {
    const variant = project.variants.find((candidate) => candidate.id === activeVariantId)
    if (!variant) return
    variant.architecture = structuredClone(architecture)
    variant.updatedAt = new Date().toISOString()
    if (project.activeVariantId === activeVariantId) project.architecture = structuredClone(architecture)
  })
  return result.ok
}
