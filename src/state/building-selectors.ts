import type { ProjectState } from './project-store'
import type { Building } from '../domain/building'
import type { Architecture, LayoutVariant } from '../domain/project'
import { architectureToBuilding } from '../domain/architecture-to-building'

/**
 * Read-only bridge from the live kitchen project to the building model (Phase 1, Step 6.1).
 *
 * The building is *derived* from the active variant's `Architecture`; nothing in the persisted
 * format changes and no existing consumer is touched. Results are cached by the source
 * `Architecture` reference so repeated selector calls return the SAME object — React/zustand
 * treat it as unchanged and do not re-render on unrelated state updates.
 *
 * This derivation can represent the current single room. Persisting genuinely new multi-room /
 * multi-floor data (which the v4 `Architecture` cannot hold) is a later, clearly-marked step
 * that adds an optional `building` field to the schema; until then this stays the source of truth.
 */
const buildingByArchitecture = new WeakMap<Architecture, Building>()

/** Derive (and cache) the building model for a given variant's architecture. */
export function buildingForVariant(variant: LayoutVariant): Building {
  const cached = buildingByArchitecture.get(variant.architecture)
  if (cached) return cached
  const building = architectureToBuilding(variant.architecture)
  buildingByArchitecture.set(variant.architecture, building)
  return building
}

/** Selector: the building model for the project's active variant, or null if none resolves. */
export function selectActiveBuilding(state: ProjectState): Building | null {
  const variant = state.project.variants.find((candidate) => candidate.id === state.project.activeVariantId)
  return variant ? buildingForVariant(variant) : null
}
