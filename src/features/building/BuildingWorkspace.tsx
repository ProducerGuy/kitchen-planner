import { useStore } from 'zustand'
import type { ProjectStore } from '../../state/project-store'
import { selectActiveBuilding } from '../../state/building-selectors'
import { commitVertexMove } from './commit-vertex-move'
import { BuildingCanvas } from './BuildingCanvas'

/**
 * Building view container (Phase 1, Step 6.3). Derives the building from the live project, lets
 * you drag a corner in the canvas, and commits the result through {@link commitVertexMove} back
 * onto the active variant's Architecture (the same source of truth as the kitchen editor).
 */

type Props = {
  store: ProjectStore
}

export function BuildingWorkspace({ store }: Props) {
  const building = useStore(store, selectActiveBuilding)
  const snapMm = useStore(store, (state) => state.project.snapMm)

  if (!building) return <div className="building-workspace-empty">No layout to show.</div>

  return (
    <div className="building-workspace" data-testid="building-workspace" style={{ width: '100%', height: '100%' }}>
      <BuildingCanvas
        building={building}
        snapMm={snapMm}
        onMoveVertex={(vertexId, point) => commitVertexMove(store, vertexId, point)}
      />
    </div>
  )
}
