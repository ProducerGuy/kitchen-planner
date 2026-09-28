import type { Building, Divider, JoinState, Level, Room, Vertex, Wall } from './building'
import { recomputeRoomGeometry } from './building-coupling'
import { wallEndpoints } from './building-geometry'
import type { PointMm } from './project'

/**
 * Edit operations on the building graph — the primitives the 2D editor (and later the WebMCP
 * tools) call. Following the existing workspace convention, every operation is pure
 * (building/level in, new building/level out) and takes explicit IDs from the caller so results
 * are deterministic and testable; no id generation or randomness lives here.
 *
 * These express Dream-mode editing (geometry only). None of them assert structure.
 */

const replaceLevel = (building: Building, levelId: string, next: Level): Building => ({
  ...building,
  levels: building.levels.map((level) => (level.id === levelId ? next : level)),
})

const findLevel = (building: Building, levelId: string): Level | undefined =>
  building.levels.find((level) => level.id === levelId)

/** Options shared by wall-creating operations. Defaults come from the building when omitted. */
interface WallSpec {
  type?: Wall['type']
  thicknessMm?: number
  heightMm?: number
  dimensionRef?: Wall['dimensionRef']
  joinA?: JoinState
  joinB?: JoinState
}

const buildWall = (building: Building, id: string, aVertexId: string, bVertexId: string, spec: WallSpec = {}): Wall => ({
  id,
  aVertexId,
  bVertexId,
  type: spec.type ?? building.defaults.wallType,
  thicknessMm: spec.thicknessMm ?? building.defaults.thicknessMm,
  heightMm: spec.heightMm ?? building.defaults.wallHeightMm,
  dimensionRef: spec.dimensionRef ?? 'inside',
  joinA: spec.joinA ?? 'rigid',
  joinB: spec.joinB ?? 'rigid',
  openings: [],
})

/**
 * Add a wall between two vertices. Either endpoint may be an existing vertex id or a brand-new
 * vertex given as `{ id, at }`; new vertices are appended to the level. Rooms are recomputed.
 */
export function addWall(
  building: Building,
  levelId: string,
  wallId: string,
  a: string | { id: string; at: PointMm },
  b: string | { id: string; at: PointMm },
  spec: WallSpec = {},
): Building {
  const level = findLevel(building, levelId)
  if (!level) return building

  const vertices = [...level.vertices]
  const ensureVertex = (endpoint: string | { id: string; at: PointMm }): string => {
    if (typeof endpoint === 'string') return endpoint
    if (!vertices.some((vertex) => vertex.id === endpoint.id)) {
      vertices.push({ id: endpoint.id, xMm: endpoint.at.x, yMm: endpoint.at.y })
    }
    return endpoint.id
  }
  const aVertexId = ensureVertex(a)
  const bVertexId = ensureVertex(b)
  if (aVertexId === bVertexId) return building
  if (level.walls.some((wall) => wall.id === wallId)) return building

  const wall = buildWall(building, wallId, aVertexId, bVertexId, spec)
  return replaceLevel(building, levelId, recomputeRoomGeometry({ ...level, vertices, walls: [...level.walls, wall] }))
}

/**
 * Split a wall by inserting a new vertex on it (the "split-to-branch" primitive — the answer to
 * "extend one wall without disturbing the room's other corners", R2). The original wall keeps
 * its `a` end and now runs a→new; a second wall (`newWallId`) runs new→b. Both halves inherit the
 * original's profile. Any room loop containing the original wall gets the new wall inserted right
 * after it, so the loop stays closed.
 *
 * `at` defaults to the wall midpoint when omitted.
 */
export function splitWall(
  building: Building,
  levelId: string,
  wallId: string,
  newVertexId: string,
  newWallId: string,
  at?: PointMm,
): Building {
  const level = findLevel(building, levelId)
  if (!level) return building
  const wall = level.walls.find((candidate) => candidate.id === wallId)
  if (!wall) return building
  if (level.vertices.some((vertex) => vertex.id === newVertexId)) return building
  if (level.walls.some((candidate) => candidate.id === newWallId)) return building

  const { a, b } = wallEndpoints(level, wall)
  const point = at ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const newVertex: Vertex = { id: newVertexId, xMm: point.x, yMm: point.y }

  const firstHalf: Wall = { ...wall, bVertexId: newVertexId, joinB: 'rigid' }
  const secondHalf: Wall = { ...wall, id: newWallId, aVertexId: newVertexId, bVertexId: wall.bVertexId, joinA: 'rigid', joinB: wall.joinB, openings: [] }

  const walls = level.walls.flatMap((candidate) => (candidate.id === wallId ? [firstHalf, secondHalf] : [candidate]))
  const rooms: Room[] = level.rooms.map((room) => ({
    ...room,
    wallLoopIds: room.wallLoopIds.flatMap((id) => (id === wallId ? [wallId, newWallId] : [id])),
  }))
  return replaceLevel(building, levelId, recomputeRoomGeometry({ ...level, vertices: [...level.vertices, newVertex], walls, rooms }))
}

/** Set the join state at one end of a wall (`a` or `b`). See {@link JoinState} / R2. */
export function setJoinState(building: Building, levelId: string, wallId: string, end: 'a' | 'b', state: JoinState): Building {
  const level = findLevel(building, levelId)
  if (!level) return building
  const walls = level.walls.map((wall) =>
    wall.id === wallId ? { ...wall, ...(end === 'a' ? { joinA: state } : { joinB: state }) } : wall)
  return replaceLevel(building, levelId, { ...level, walls })
}

/** Declare a room from an existing loop of walls. The loop must reference walls that exist. */
export function addRoom(building: Building, levelId: string, room: Room): Building {
  const level = findLevel(building, levelId)
  if (!level) return building
  if (level.rooms.some((existing) => existing.id === room.id)) return building
  const wallIds = new Set(level.walls.map((wall) => wall.id))
  if (room.wallLoopIds.length < 3 || !room.wallLoopIds.every((id) => wallIds.has(id))) return building
  return replaceLevel(building, levelId, recomputeRoomGeometry({ ...level, rooms: [...level.rooms, room] }))
}

/** Add an open-plan divider between two existing vertices (R6 — splits space, no physical wall). */
export function addDivider(building: Building, levelId: string, divider: Divider): Building {
  const level = findLevel(building, levelId)
  if (!level) return building
  if (level.dividers.some((existing) => existing.id === divider.id)) return building
  const vertexIds = new Set(level.vertices.map((vertex) => vertex.id))
  if (divider.aVertexId === divider.bVertexId || !vertexIds.has(divider.aVertexId) || !vertexIds.has(divider.bVertexId)) return building
  return replaceLevel(building, levelId, { ...level, dividers: [...level.dividers, divider] })
}

/**
 * Add a new floor level. When `copyFromLevelId` is given, the new level starts as a copy of that
 * level's graph (re-id'd by prefix) and is `linkedFromLevelId`-linked to it; otherwise it is blank.
 * The user chooses "copy the floor below or start blank", mirroring every consumer tool (R5).
 */
export function addLevel(
  building: Building,
  newLevel: { id: string; name: string; elevationMm: number; heightMm: number; slabThicknessMm: number },
  copyFromLevelId?: string,
): Building {
  if (building.levels.some((level) => level.id === newLevel.id)) return building

  const source = copyFromLevelId ? findLevel(building, copyFromLevelId) : undefined
  const prefix = `${newLevel.id}:`
  const level: Level = source
    ? (() => {
        const remap = (id: string) => `${prefix}${id}`
        return {
          id: newLevel.id,
          name: newLevel.name,
          kind: 'floor',
          elevationMm: newLevel.elevationMm,
          heightMm: newLevel.heightMm,
          slabThicknessMm: newLevel.slabThicknessMm,
          vertices: source.vertices.map((vertex) => ({ ...vertex, id: remap(vertex.id) })),
          walls: source.walls.map((wall) => ({
            ...structuredClone(wall),
            id: remap(wall.id),
            aVertexId: remap(wall.aVertexId),
            bVertexId: remap(wall.bVertexId),
          })),
          rooms: source.rooms.map((room) => ({
            ...structuredClone(room),
            id: remap(room.id),
            wallLoopIds: room.wallLoopIds.map(remap),
          })),
          dividers: source.dividers.map((divider) => ({
            ...structuredClone(divider),
            id: remap(divider.id),
            aVertexId: remap(divider.aVertexId),
            bVertexId: remap(divider.bVertexId),
          })),
          pillars: structuredClone(source.pillars),
          zones: structuredClone(source.zones),
          linkedFromLevelId: copyFromLevelId,
          locked: false,
          structuralNotes: [],
        }
      })()
    : {
        id: newLevel.id,
        name: newLevel.name,
        kind: 'floor',
        elevationMm: newLevel.elevationMm,
        heightMm: newLevel.heightMm,
        slabThicknessMm: newLevel.slabThicknessMm,
        vertices: [],
        walls: [],
        rooms: [],
        dividers: [],
        pillars: [],
        zones: [],
        locked: false,
        structuralNotes: [],
      }

  return { ...building, levels: [...building.levels, recomputeRoomGeometry(level)] }
}

/**
 * Lock a level: deliberately break its live link to a source level and append a structural note
 * for attention (the "lock floor" escape hatch — a divergence like a cantilever is flagged, never
 * blocked, and never silently reconciled). Pure; the caller supplies the note id + timestamp.
 */
export function lockLevel(building: Building, levelId: string, note: { id: string; message: string; createdAt: string }): Building {
  const level = findLevel(building, levelId)
  if (!level) return building
  const next: Level = {
    ...level,
    locked: true,
    linkedFromLevelId: undefined,
    structuralNotes: [...level.structuralNotes, note],
  }
  return replaceLevel(building, levelId, next)
}
