# Phase 1 — Full-House Model

**Status:** proposed, awaiting approval. No code until this is signed off.
**Goal:** replace the single-room `Architecture` with a building that has floors, rooms, and
**walls as first-class objects**, wired so that geometry moves in tandem (the "responsive" model).
This is the foundation every later phase stands on.

---

## 1. The decisive choice: wall-centric topology

Today a room is a `roomPolygon` (a loop of points) and **walls are just the edges of that
polygon** — there is no wall object. Two rooms sharing a wall would each store their own copy of
that edge, so moving one would not move the other. That directly contradicts the "extend a wall
and everything follows" model.

**Proposal: a node/edge graph (wall-centric), the way parametric planners and BIM tools work.**

```
Node        a shared point in plan (x, y) on a level
Wall        an edge between two Nodes; carries thickness, height, type, material
Room/Space  an area enclosed by a loop of Walls (name, function, floor finish)
Level        a horizontal slice (elevation, height): Foundation, Level 0, Level 1, …
Building     the whole house: ordered Levels + global settings
Opening      a door/window that belongs to a Wall (not a room)
```

Why this is the right call:

- **Shared walls are shared data.** A wall between kitchen and hall is *one* `Wall` referenced by
  both rooms. Move its nodes → both rooms reflow automatically. This is the whole ballgame for
  your "responsive" vision.
- **Anchoring is natural.** An outlet, a pipe run, a stud — anything in Phase 2 — anchors to a
  `Wall` (or a node) and a parametric offset. When the wall's nodes move, the anchor resolves to a
  new world position for free. No "decoupling."
- **Foundation & floor mirroring become derivations.** The foundation footprint is the union of a
  level's room areas; an upper floor mirrors the level below by *sharing/copying its wall graph*.
  "Extend a wall → foundation extends" is then automatic, not special-cased.
- **It maps cleanly to IFC later** (Phase 5): `Node`→placement, `Wall`→`IfcWall`,
  `Room`→`IfcSpace`, `Level`→`IfcBuildingStorey`. We get CAD/BIM export almost for free.

Cost: the 2D editor changes from "drag a polygon vertex" to "drag a node / drag a wall," and the
3D scene builds walls from the graph instead of extruding one polygon. That's real work but it's
exactly the work the vision requires, and the existing layered editor/scene make it tractable.

> **This is the one decision I most want your explicit yes on.** Everything below assumes it.

---

## 2. Target schema (v5)

New canonical shapes in `src/domain/project-schema.ts` (Zod) mirrored in `src/domain/project.ts`.
All lengths stay **millimetre-native**.

```
Building {
  levels: Level[]              // ordered bottom→top; includes the Foundation level
  activeLevelId
  defaultWallType, defaultWallHeightMm, defaultThicknessMm
}

Level {
  id, name, kind: 'foundation' | 'floor'
  elevationMm                  // base height above datum
  heightMm                     // floor-to-floor
  nodes: Node[]                // { id, xMm, yMm }
  walls: Wall[]                // { id, aNodeId, bNodeId, thicknessMm, heightMm, type, openings[] }
  rooms: Room[]                // { id, name, function, wallIds[] (a loop), floorFinish? }
  pillars, zones               // carried over, now level-scoped
  mirrorsLevelId?              // if set, this level is derived from another (see §4)
  locked: boolean              // "lock floor" mode — see §4
  structuralNotes: Note[]      // engineer-required flags when a level breaks mirroring
}
```

Foundation is just a `Level` with `kind:'foundation'` whose wall graph is derived from the
lowest floor's footprint (thickened to footing width). It participates in the same coupling.

`KitchenProject` (to be renamed `HouseProject` in a later cosmetic pass) gains `building` and
retires the single `architecture`. **Variants** (`LayoutVariant`) still work — each variant owns a
`Building` instead of an `Architecture`. Scenarios/simulation stay as-is for now.

---

## 3. Migration (v4 → v5) — non-destructive

In `src/state/persistence.ts::migrate`, a v4 project (one room polygon) becomes:

1. One `Building` with one `floor` Level (`Level 0`) + one derived `foundation` Level.
2. The `roomPolygon` points → `Node[]`; each polygon edge → a `Wall` (shared endpoints become
   shared nodes). Existing `wallHeightMm` → per-wall height; a default thickness is applied.
3. The whole loop → one `Room` ("Room 1"), preserving name/units.
4. Existing `openings` re-parented from `top/right/bottom/left` + `segmentIndex` onto the matching
   `Wall`. `pillars`/`storageZones` move onto the Level unchanged.

Every existing saved project and the bundled demo kitchen must round-trip and render identically
after migration. This is covered by tests before anything else is wired up.

---

## 4. The coupling engine (the "responsive" behavior)

A small, framework-independent module (lives in `src/core/spatial` — the generic layer, the right
long-term host) that, given an edit to nodes/walls, resolves all dependent geometry **before** the
change is committed. It runs inside the existing **preview→apply** pipeline
(`workspace-facade.ts`), so every edit already gets recomputed + diagnosed before commit.

Coupling rules:

- **Wall/node move → rooms reflow.** Rooms are wall loops, so this is automatic once geometry is a
  graph.
- **Anchored elements follow.** (Phase 2 MEP, but designed now.) Anything anchored to a wall stores
  `{ wallId, offsetAlong, offsetFromFace }`; its world position is *derived*, so it moves with the
  wall. It only errors if the resolved position violates a rule.
- **Foundation mirrors footprint.** The foundation level's graph is recomputed from the union of
  the lowest floor's room footprint whenever that footprint changes.
- **Floor mirroring.** A Level with `mirrorsLevelId` derives its wall graph from the referenced
  level. Editing the source updates the mirror.
- **Lock-floor mode.** Setting `locked` (or editing a mirrored level directly) **breaks** the
  mirror for that level and appends a `structuralNote` ("Level 1 diverges from Level 0 footprint —
  requires structural review for cantilever/transfer"). Nothing is blocked; it's flagged.

---

## 5. Code-compliance review hook (design now, rules in Phase 2+)

The diagnostics layer (`src/domain/layout-diagnostics.ts`, surfaced through
`analyzeLayout`/`check_operational_essentials`) grows a **jurisdiction-pluggable rule registry**.
A rule returns a `ComplianceNote`:

```
ComplianceNote {
  ruleId, jurisdiction: 'US', severity: 'error' | 'warning'
  message            // "Hallway is 610 mm (2'0"). Minimum 914 mm (3'0") per IRC R311.6."
  citation           // code section
  targetIds[]        // wall/room/opening IDs that failed
  focus              // { levelId, view: 'top', bboxMm } for deep-link jump-to-view
}
```

The UI renders notes as a reviewable list; clicking one selects `targetIds`, switches to the
level's top-down view, and frames `focus.bboxMm` — reusing the existing `select_components` +
`set_app_view` + `focus_camera` plumbing. **We build this note→geometry→jump-to-view path in
Phase 1 with one or two trivial rules** (e.g. min hallway width, min room area) so the whole loop
is proven end-to-end; the real US NEC/IPC rule sets are filled in during Phase 2.

---

## 6. 2D editor & 3D scene changes

**2D (`src/features/editor/`)** — the Konva layers stay; their inputs change from one polygon to
the level's graph:
- `RoomOutlineLayer` → node/wall editing (drag nodes, drag walls, split/join, add room).
- `ArchitectureLayer` renders walls with thickness; `OpeningOverlayLayer` re-parents to walls.
- New: a **level switcher** (which floor you're editing) and a faint underlay of the level below.

**3D (`src/features/scene/`)** — `wall-geometry.ts` builds wall solids from the graph (thickness +
height) instead of extruding one polygon; levels stack by `elevationMm`. The walkthrough and visual
registry are unaffected in structure.

**Write ops (`src/core/workspace/workspace-operation.ts`)** — new operations: `add_wall`,
`move_node`, `split_wall`, `add_room`, `add_level`, `set_level_mirror`, `lock_level`, plus
re-parented `add_opening`. Each validated and applied in `execute-workspace-batch.ts`.

---

## 7. Implementation sequence (each step independently testable, TDD)

1. **Schema v5 + types** — add `Building/Level/Node/Wall/Room`; keep v4 readable. Tests: schema
   validates; invariants (wall endpoints exist, room loops close) enforced.
2. **Migration v4→v5** — demo kitchen + saved projects round-trip identically. Tests first.
3. **Read path** — generalize `spatial-adapter.ts` + queries so `get_layout`/read tools speak the
   new model. Editor/scene still render (from migrated single room) — no visual regression.
4. **Coupling engine** — node/wall move → room reflow + foundation footprint; unit-tested in
   isolation, no UI yet.
5. **Write ops** — `move_node`, `add_wall`, `add_room`, `add_level`, mirror/lock; through
   preview→apply, undo/redo intact.
6. **2D editor** — node/wall editing + level switcher.
7. **3D scene** — walls-from-graph + level stacking.
8. **Compliance hook** — `ComplianceNote` type + note→jump-to-view loop + 1–2 placeholder rules.

Steps 1–4 are pure model/logic (no visual risk) and land first. UI (6–7) is where it becomes
tangible. We commit + verify after each step.

---

## 8. Open decisions for you

- **D1 — Topology:** approve wall-centric node/edge graph? (§1) *This gates everything.*
- **D2 — Rename scope:** keep internal names like `KitchenProject`/kitchen catalog for now (rename
  is cosmetic, high-churn) and do a dedicated rename pass later? Recommend **yes, defer**.
- **D3 — Keep the kitchen simulation?** The busy-service sim is kitchen-specific. Keep it working
  through Phase 1 (cheap) and decide its fate later? Recommend **keep for now**.
- **D4 — Scope of Phase 1 UI:** is drag-node/drag-wall + level switcher + one demo two-room,
  two-floor house an acceptable "Phase 1 done" bar, with polish deferred? 
