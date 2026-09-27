import type { Millimetres, PointMm, Pillar, StorageZone } from './project'

/**
 * Home Planner building model (Phase 1, schema v5).
 *
 * A building is a wall-centric shared-node graph: shared {@link Vertex} anchors,
 * {@link Wall} edges between them, {@link Room}s auto-derived from wall loops, and
 * {@link Level}s stacked vertically. Because a wall shared by two rooms is ONE object
 * referenced by both, moving its vertices reflows both rooms — the parametric coupling
 * this whole project is built on.
 *
 * This module is additive. It does not yet replace the single-room `Architecture`; that
 * migration lands in later Phase 1 steps. See docs/home-planner/phase-1-house-model.md.
 */

/** Which structural role a wall plays; drives thickness defaults and (later) code rules. */
export type WallType = 'interior' | 'exterior' | 'foundation'

/**
 * Which face a typed wall length/position is measured against (fixes the universal
 * "I typed 10 ft but the room is 9'8"" confusion — requirement R3).
 */
export type DimensionReference = 'inside' | 'center' | 'outside'

/**
 * How a wall end behaves when a shared corner moves (requirement R2):
 * - `rigid`: the end follows the shared vertex (default coupling).
 * - `hinged`: the end follows the vertex but the wall may pivot to preserve its neighbour.
 * - `independent`: the end is detached and moves alone.
 */
export type JoinState = 'rigid' | 'hinged' | 'independent'

/** A level is either the (bottom) foundation or an occupiable floor. */
export type LevelKind = 'foundation' | 'floor'

/** A shared anchor point in a level's plan graph. Walls reference vertices by id. */
export interface Vertex {
  id: string
  xMm: Millimetres
  yMm: Millimetres
}

/** A door/window/opening cut into a wall, positioned along that wall's centreline. */
export interface WallOpening {
  id: string
  label: string
  kind: 'door' | 'window' | 'service-window' | 'sealed-opening'
  /** Distance from the wall's start vertex (`aVertexId`) along the wall centreline. */
  offsetMm: Millimetres
  widthMm: Millimetres
  sillHeightMm?: Millimetres
  heightMm?: Millimetres
  doorType?: 'hinged' | 'double-hinged' | 'sliding' | 'double-sliding'
  swingHinge?: 'start' | 'end'
  swingDirection?: 'inward' | 'outward'
  swingDepthMm?: Millimetres
  /** Carried from the kitchen model; harmless for general rooms. */
  flow?: 'entry' | 'clean-out' | 'dirty-in' | 'closed'
}

/** A wall: an edge between two shared vertices, with a physical profile and join states. */
export interface Wall {
  id: string
  aVertexId: string
  bVertexId: string
  thicknessMm: Millimetres
  heightMm: Millimetres
  type: WallType
  /** Which face `offsetMm`/typed dimensions reference. See {@link DimensionReference}. */
  dimensionRef: DimensionReference
  /** Join behaviour at the `aVertexId` and `bVertexId` ends. See {@link JoinState}. */
  joinA: JoinState
  joinB: JoinState
  openings: WallOpening[]
}

/**
 * A room, auto-derived as an enclosed loop of walls. `wallLoopIds` lists the bounding
 * walls; a wall on the boundary of two rooms appears in both loops (shared-wall model).
 * `cachedPoly`/`cachedAreaMm2` are derived conveniences for labels and takeoffs.
 */
export interface Room {
  id: string
  name: string
  function?: string
  wallLoopIds: string[]
  finish?: string
  cachedPoly?: PointMm[]
  cachedAreaMm2?: number
}

/**
 * An open-plan divider: partitions space into distinct rooms WITHOUT a physical wall
 * (requirement R6 — no fake walls for open kitchen/living areas).
 */
export interface Divider {
  id: string
  aVertexId: string
  bVertexId: string
  label?: string
}

/** A structural-review flag appended when a level deliberately breaks its live link. */
export interface StructuralNote {
  id: string
  message: string
  createdAt: string
}

/**
 * A horizontal slice of the building. The foundation is a level with `kind: 'foundation'`.
 * `linkedFromLevelId` marks a level as live-derived from another (requirement R5 — a live
 * link, not a destructive copy); `locked` deliberately breaks that link and flags review.
 */
export interface Level {
  id: string
  name: string
  kind: LevelKind
  elevationMm: Millimetres
  heightMm: Millimetres
  slabThicknessMm: Millimetres
  vertices: Vertex[]
  walls: Wall[]
  rooms: Room[]
  dividers: Divider[]
  pillars: Pillar[]
  zones: StorageZone[]
  linkedFromLevelId?: string
  locked: boolean
  structuralNotes: StructuralNote[]
}

/** The whole house: ordered levels (bottom to top) plus editor defaults. */
export interface Building {
  levels: Level[]
  activeLevelId: string
  defaults: {
    wallType: WallType
    wallHeightMm: Millimetres
    thicknessMm: Millimetres
  }
}
