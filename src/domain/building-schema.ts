import { z } from 'zod'

/**
 * Zod validation for the Home Planner building model ({@link ../building}).
 *
 * Beyond field-level checks, `superRefine` enforces the structural invariants that keep the
 * graph sane and prevent the corrupt states that plague incumbent tools (requirement R7):
 * wall endpoints must exist, no zero-length walls, room loops reference real walls, ids are
 * unique, and level links resolve. Near-coincident welding and gap repair are NOT done here —
 * that is the coupling engine's job (requirement R1); the schema rejects only truly degenerate
 * geometry.
 */

/** Squared-distance floor below which two vertices are the same point → a zero-length wall. */
const ZERO_LENGTH_EPSILON_MM2 = 1e-6

const idSchema = z.string().min(1)

const vertexSchema = z.object({
  id: idSchema,
  xMm: z.number().finite(),
  yMm: z.number().finite(),
}).strict()

const wallOpeningSchema = z.object({
  id: idSchema,
  label: z.string().min(1),
  kind: z.enum(['door', 'window', 'service-window', 'sealed-opening']),
  offsetMm: z.number().nonnegative().finite(),
  widthMm: z.number().positive().finite(),
  sillHeightMm: z.number().nonnegative().finite().optional(),
  heightMm: z.number().positive().finite().optional(),
  doorType: z.enum(['hinged', 'double-hinged', 'sliding', 'double-sliding']).optional(),
  swingHinge: z.enum(['start', 'end']).optional(),
  swingDirection: z.enum(['inward', 'outward']).optional(),
  swingDepthMm: z.number().nonnegative().finite().optional(),
  flow: z.enum(['entry', 'clean-out', 'dirty-in', 'closed']).optional(),
}).strict()

const wallSchema = z.object({
  id: idSchema,
  aVertexId: idSchema,
  bVertexId: idSchema,
  thicknessMm: z.number().positive().finite(),
  heightMm: z.number().positive().finite(),
  type: z.enum(['interior', 'exterior', 'foundation']),
  dimensionRef: z.enum(['inside', 'center', 'outside']),
  joinA: z.enum(['rigid', 'hinged', 'independent']),
  joinB: z.enum(['rigid', 'hinged', 'independent']),
  openings: z.array(wallOpeningSchema),
}).strict()

const roomSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  function: z.string().min(1).optional(),
  wallLoopIds: z.array(idSchema).min(3),
  finish: z.string().min(1).optional(),
  cachedPoly: z.array(z.object({ x: z.number().finite(), y: z.number().finite() }).strict()).optional(),
  cachedAreaMm2: z.number().nonnegative().finite().optional(),
}).strict()

const dividerSchema = z.object({
  id: idSchema,
  aVertexId: idSchema,
  bVertexId: idSchema,
  label: z.string().min(1).optional(),
}).strict()

const structuralNoteSchema = z.object({
  id: idSchema,
  message: z.string().min(1),
  createdAt: z.string().datetime(),
}).strict()

const rectSchema = z.object({
  id: idSchema,
  xMm: z.number().finite(),
  yMm: z.number().finite(),
  widthMm: z.number().positive().finite(),
  depthMm: z.number().positive().finite(),
}).strict()

const pillarSchema = rectSchema.extend({ shape: z.enum(['round']).optional() }).strict()
const zoneSchema = rectSchema.extend({ label: z.string().min(1), adjacent: z.boolean() }).strict()

const levelSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  kind: z.enum(['foundation', 'floor']),
  elevationMm: z.number().finite(),
  heightMm: z.number().positive().finite(),
  slabThicknessMm: z.number().nonnegative().finite(),
  vertices: z.array(vertexSchema),
  walls: z.array(wallSchema),
  rooms: z.array(roomSchema),
  dividers: z.array(dividerSchema),
  pillars: z.array(pillarSchema),
  zones: z.array(zoneSchema),
  linkedFromLevelId: idSchema.optional(),
  locked: z.boolean(),
  structuralNotes: z.array(structuralNoteSchema),
}).strict()

const duplicateIndexes = (values: readonly string[]) =>
  values.flatMap((value, index) => (values.indexOf(value) === index ? [] : [index]))

export const buildingSchema = z.object({
  levels: z.array(levelSchema).min(1),
  activeLevelId: idSchema,
  defaults: z.object({
    wallType: z.enum(['interior', 'exterior', 'foundation']),
    wallHeightMm: z.number().positive().finite(),
    thicknessMm: z.number().positive().finite(),
  }).strict(),
}).strict().superRefine((building, context) => {
  const levelIds = building.levels.map((level) => level.id)
  duplicateIndexes(levelIds).forEach((index) =>
    context.addIssue({ code: 'custom', path: ['levels', index, 'id'], message: 'Level IDs must be unique' }))
  const levelIdSet = new Set(levelIds)

  if (!levelIdSet.has(building.activeLevelId)) {
    context.addIssue({ code: 'custom', path: ['activeLevelId'], message: 'Active level does not exist' })
  }

  building.levels.forEach((level, levelIndex) => {
    const at = (...path: (string | number)[]) => ['levels', levelIndex, ...path]

    if (level.linkedFromLevelId !== undefined) {
      if (level.linkedFromLevelId === level.id || !levelIdSet.has(level.linkedFromLevelId)) {
        context.addIssue({ code: 'custom', path: at('linkedFromLevelId'), message: 'Linked level must reference a different existing level' })
      }
    }

    const vertexIds = level.vertices.map((vertex) => vertex.id)
    duplicateIndexes(vertexIds).forEach((index) =>
      context.addIssue({ code: 'custom', path: at('vertices', index, 'id'), message: 'Vertex IDs must be unique within a level' }))
    const vertexById = new Map(level.vertices.map((vertex) => [vertex.id, vertex]))

    duplicateIndexes(level.walls.map((wall) => wall.id)).forEach((index) =>
      context.addIssue({ code: 'custom', path: at('walls', index, 'id'), message: 'Wall IDs must be unique within a level' }))

    level.walls.forEach((wall, wallIndex) => {
      const a = vertexById.get(wall.aVertexId)
      const b = vertexById.get(wall.bVertexId)
      if (!a) context.addIssue({ code: 'custom', path: at('walls', wallIndex, 'aVertexId'), message: 'Wall start vertex does not exist in this level' })
      if (!b) context.addIssue({ code: 'custom', path: at('walls', wallIndex, 'bVertexId'), message: 'Wall end vertex does not exist in this level' })
      if (a && b) {
        const distanceMm2 = (a.xMm - b.xMm) ** 2 + (a.yMm - b.yMm) ** 2
        if (wall.aVertexId === wall.bVertexId || distanceMm2 <= ZERO_LENGTH_EPSILON_MM2) {
          context.addIssue({ code: 'custom', path: at('walls', wallIndex), message: 'Wall has zero length (its two vertices are the same point)' })
        }
      }
      duplicateIndexes(wall.openings.map((opening) => opening.id)).forEach((index) =>
        context.addIssue({ code: 'custom', path: at('walls', wallIndex, 'openings', index, 'id'), message: 'Opening IDs must be unique within a wall' }))
    })

    const wallIdSet = new Set(level.walls.map((wall) => wall.id))
    duplicateIndexes(level.rooms.map((room) => room.id)).forEach((index) =>
      context.addIssue({ code: 'custom', path: at('rooms', index, 'id'), message: 'Room IDs must be unique within a level' }))
    level.rooms.forEach((room, roomIndex) => {
      room.wallLoopIds.forEach((wallId, wallLoopIndex) => {
        if (!wallIdSet.has(wallId)) {
          context.addIssue({ code: 'custom', path: at('rooms', roomIndex, 'wallLoopIds', wallLoopIndex), message: 'Room boundary references a wall that does not exist in this level' })
        }
      })
    })

    duplicateIndexes(level.dividers.map((divider) => divider.id)).forEach((index) =>
      context.addIssue({ code: 'custom', path: at('dividers', index, 'id'), message: 'Divider IDs must be unique within a level' }))
    level.dividers.forEach((divider, dividerIndex) => {
      if (!vertexById.has(divider.aVertexId)) context.addIssue({ code: 'custom', path: at('dividers', dividerIndex, 'aVertexId'), message: 'Divider start vertex does not exist in this level' })
      if (!vertexById.has(divider.bVertexId)) context.addIssue({ code: 'custom', path: at('dividers', dividerIndex, 'bVertexId'), message: 'Divider end vertex does not exist in this level' })
      if (divider.aVertexId === divider.bVertexId) context.addIssue({ code: 'custom', path: at('dividers', dividerIndex), message: 'Divider has zero length (its two vertices are the same point)' })
    })
  })
})

export type BuildingSchema = z.infer<typeof buildingSchema>
