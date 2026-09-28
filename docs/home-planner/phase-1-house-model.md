# Phase 1 — Full-House Model

**Status:** model **locked** (informed by a survey of Sweet Home 3D, Floorplanner, Planner 5D,
RoomSketcher, Archilogic, SketchUp, Revit + their community failure modes). Implementation not yet
started. No code until the sequence in §8 is kicked off.

**Goal:** generalize the single-room `Architecture` into a **building** — floors, rooms, and
**walls as first-class objects** — wired so geometry moves in tandem (the "responsive" model),
while deliberately fixing the seven recurring problems that plague the incumbent tools.

---

## 1. The model (locked): wall-centric graph + auto-rooms

The industry — consumer (Floorplanner, Archilogic) and professional (Revit/IFC) — converges on a
**shared-node wall graph with auto-detected rooms**. We adopt it, plus two proven escape hatches
for independent editing.

```
Vertex      a shared anchor point (x, y) on a level
Wall        an edge between two Vertices; thickness, height, type, per-end join-state
Room        an area auto-derived from an enclosed loop of Walls (name, function, finish)
Level       a horizontal slice (elevation, height, slab thickness); Foundation is one
Building    ordered Levels + defaults; may share a wall graph across levels (live link)
Opening     a door/window belonging to a Wall
```

Why this and not the current polygon: a wall shared by two rooms is **one** `Wall` referenced by
both — move its vertices and both rooms reflow, automatically. That is the whole "extend a wall and
everything follows" behavior. It also maps ~1:1 to IFC (`Vertex`→placement, `Wall`→`IfcWall`,
`Room`→`IfcSpace`, `Level`→`IfcBuildingStorey`), making Phase 5 CAD/BIM export cheap.

**Independent-anchor editing** (the user's "extend one wall without dragging the room's other
corners") is solved the way every mature tool solves it — we do both:
- **Split-to-branch:** tap a wall → a new vertex appears there → drag it out. The original room's
  other corners never move. New rooms branch off without disturbing anything.
- **Per-corner join-state:** each wall-end is `rigid | hinged | independent` (Revit's
  allow/disallow-join, made visible and one-click). Shared corners move together only when you grab
  the shared corner; freeze one when you want it to move alone.

---

## 1b. Two modes: Dream and Make it Real (defining principle)

The app has two modes over one model, mirroring how the profession actually works (architect
owns space/form/intent; structural engineer owns bearing walls, foundations, framing, and
*stamps* them). This serves both audiences from one design — the unlicensed hobbyist who "just
wants to have fun" and the builder / architect / engineer / trades who need realism and
trustworthy handoff. Realism is opt-in and progressive, never a toll gate.

- **Dream mode** — design freely. A wall is just a wall; nothing structural constrains a
  decision. Rooms reflow as walls move (sound geometry). A **basic foundation baseline** exists
  as a convenient starting slab everything builds off — fully editable (expand, shrink, reshape),
  offered as a default, **never asserted as an engineered fact** (New Orleans, Bali, high water
  tables, and seismic zones all differ; the app must not pretend it knows).

- **Make it Real mode** — layer realism on top. Mark walls load-bearing (as you draw, or define
  later), add/confirm foundation and framing, run code checks. Structure is a **separate layer
  that references the design**, carrying a `proposed → confirmed` state (the software analog of a
  stamp). The app **proposes**; a human/engineer **confirms**. Divergence between design and
  structure is surfaced as a **flag for attention** — e.g. "this room cantilevers past the
  foundation; add support across X" — never a silent auto-fix or overwrite.

Load-bearing / structure is therefore always a label/layer applied on top of the design, never
baked into it. This matches Revit's physical-vs-analytical split and IFC's discipline-federated
models (`IfcStructuralAnalysisModel` referencing physical elements), which deliberately avoid
auto-generating the structural interpretation.

The per-trade views the user wants later (concrete, steel, electrical, plumbing — each its own
reviewable sheet, as US permit sets already separate by trade) are a natural extension of the
Make it Real layer. Deferred, but the model is being shaped to allow it.

---

## 2. Target schema (v5)

New canonical shapes in `src/domain/project-schema.ts` (Zod) mirrored in `src/domain/project.ts`.
Millimetre-native throughout.

```
Building {
  levels: Level[]              // ordered bottom→top; includes the Foundation level
  activeLevelId
  defaults { wallType, wallHeightMm, thicknessMm }
}

Level {
  id, name, kind: 'foundation' | 'floor'
  elevationMm, heightMm, slabThicknessMm
  vertices: Vertex[]           // { id, xMm, yMm }
  walls: Wall[]                // see below
  rooms: Room[]                // { id, name, function, wallLoopIds[], finish?, cachedPoly, cachedAreaMm2 }
  dividers: Divider[]          // room-splitting lines with NO physical wall (open-plan §req6)
  pillars, zones               // carried over, level-scoped
  linkedFromLevelId?           // live link to a source level (see §4) — not a destructive copy
  overrides?                   // per-level deltas on a linked graph
  locked: boolean              // deliberate break of the live link → structural review flag
  structuralNotes: Note[]
}

Wall {
  id, aVertexId, bVertexId
  thicknessMm, heightMm, type: 'interior' | 'exterior' | 'foundation'
  dimensionRef: 'inside' | 'center' | 'outside'   // which face a typed length means (§req3)
  joinA, joinB: 'rigid' | 'hinged' | 'independent' // per-end join-state (§1, §req2)
  openings: Opening[]
}
```

`KitchenProject` gains `building` and retires the single `architecture` (internal rename to
`HouseProject` deferred — cosmetic, high-churn). **Variants** still work: each owns a `Building`.
Scenarios/simulation stay as-is.

---

## 3. Migration (v4 → v5) — non-destructive

In `src/state/persistence.ts::migrate`, a v4 project (one room polygon) becomes: one `Building` →
one `floor` Level (`Level 0`) + one derived `foundation` Level; `roomPolygon` points → `Vertex[]`
(shared endpoints deduped); each edge → a `Wall`; the loop → one `Room`; existing `openings`
re-parented onto their `Wall`; pillars/zones moved onto the Level. **The bundled demo kitchen and
every saved project must round-trip and render identically** — tests cover this before anything is
wired.

---

## 4. Coupling engine (the "responsive" behavior)

A framework-independent module in `src/core/spatial` (the generic layer — the right long-term host),
run inside the existing **preview→apply** pipeline (`workspace-facade.ts`) so every edit is
recomputed + diagnosed **before** commit. Rules:

- **Vertex/wall move → rooms reflow** (rooms are wall loops — automatic; `moveVertex`).
- **Foundation is NOT auto-mirrored.** Moving a floor wall never silently mutates the foundation:
  that would assert structure the app has no business asserting (it breaks on cantilevers,
  setbacks, and non-bearing walls). The foundation is an editable baseline. Re-baselining it to
  the current footprint is an **explicit, opt-in** action (`syncLinkedFoundations`) offered in
  Make it Real mode; divergence is otherwise a flag, not a rewrite.
- **Gap tolerance (R1):** `weldCoincidentVertices` merges near-coincident vertices so an invisible
  gap can't silently break room/floor detection.
- **Anchored elements follow** (Phase 2 MEP; designed now): anything anchored stores
  `{ wallId, offsetAlong, offsetFromFace }`; world position is derived, so it moves with the wall.
  Errors only if the *resolved* position breaks a rule.
- **Live-linked floors:** a Level with `linkedFromLevelId` references a source level (per-level
  `overrides` planned) — a link, not the destructive one-time copy every incumbent uses (§req5).
- **Lock-floor:** `locked` (or editing a linked level) breaks the link and appends a
  `structuralNote`. Never blocked; flagged.

---

## 5. Design requirements — fixing the incumbents' known failures

These are **hard requirements**, drawn from documented community complaints. Two principles govern
all of them: **never fail silently** (surface the cause at the offending geometry) and **tolerance
is a feature** (accept imprecise human input and resolve to intent).

| # | Incumbent failure | Our requirement |
|---|---|---|
| **R1** | A sub-visible gap → no room/floor/ceiling, silently | Auto-weld vertices within tolerance; detect near-closed loops and offer one-click "close this Nmm gap" with the gap highlighted; if a region *should* be a room but isn't, show why (glow the open edge) — never omit silently; continuously de-dupe coincident vertices |
| **R2** | Shared corner warps neighbor; can't cleanly un-join | Join-state is a visible per-corner object (`rigid/hinged/independent`); one-click **Detach**; a keep-orthogonal constraint so a corner move doesn't shear the room; **ghost preview of exactly what will move** before commit (cheap via preview pipeline) |
| **R3** | "Typed 10 ft, room is 9'8"" — centerline vs face | Per-wall selectable `dimensionRef`; typing a **clear inside** dimension back-solves wall placement; changing thickness never silently changes a room's clear area without showing which face is anchored |
| **R4** | Magnetism simultaneously too grabby and too weak | Axis-independent snapping (snapping X can't nudge Y); hold-to-suppress key **and** persistent toggle; snap to room edges + typed dimensions, not just vertices; always show what's being snapped to |
| **R5** | Multi-floor copy → silent drift; no propagation | Live-linked level stack with per-level overrides (§4); explicit "propagate to floors above/below"; proactively flag vertical misalignment and inter-floor gaps |
| **R6** | Open-plan needs fake walls | `Divider` lines partition open space with no physical wall; manual room merge/split decoupled from full enclosure |
| **R7** | Destructive edits / cloud-sync data loss | Already local-first with autosave + last-known-good here — preserve it; make **every** structural op undoable (joins/unjoins, floor ops); validate to a known-good invariant (no zero-length walls, no unresolved dup vertices); never persist a corrupt join state without a flagged one-click repair |

---

## 6. Code-compliance review hook (design now, US rule sets in Phase 2+)

Diagnostics (`src/domain/layout-diagnostics.ts`, via `analyzeLayout`) grows a
**jurisdiction-pluggable rule registry** (US first). A rule returns:

```
ComplianceNote {
  ruleId, jurisdiction: 'US', severity: 'error' | 'warning'
  message      // "Hallway is 610 mm (2'0"). Minimum 914 mm (3'0") per IRC R311.6."
  citation
  targetIds[]  // wall/room/opening IDs that failed
  focus        // { levelId, view:'top', bboxMm } for deep-link jump-to-view
}
```

UI renders notes as a reviewable list; clicking one selects `targetIds`, switches to that level's
top-down view, and frames `focus.bboxMm` (reusing `select_components` + `set_app_view` +
`focus_camera`). **Phase 1 proves the whole note→geometry→jump-to-view loop with 1–2 placeholder
rules** (min hallway width, min room area); real NEC/IPC rule sets land in Phase 2.

---

## 7. 2D editor & 3D scene changes

**2D (`src/features/editor/`)** — Konva layers stay; inputs shift from one polygon to the level
graph: node/wall editing (drag, split-to-branch, detach), walls rendered with thickness, openings
re-parented to walls, a **level switcher** + dimmed underlay of the level below.

**3D (`src/features/scene/`)** — `wall-geometry.ts` builds wall solids from the graph
(thickness + height); levels stack by `elevationMm`; walkthrough + visual registry unchanged in
structure.

**Write ops (`src/core/workspace/workspace-operation.ts`)** — new: `add_wall`, `move_vertex`,
`split_wall`, `set_join_state`, `add_room`, `add_divider`, `add_level`, `link_level`, `lock_level`,
plus re-parented `add_opening`. Each validated in `execute-workspace-batch.ts`.

---

## 8. Implementation sequence (each step independently testable, TDD)

1. **Schema v5 + types** — `Building/Level/Vertex/Wall/Room/Divider`; v4 stays readable. Tests:
   validation + invariants (wall endpoints exist, loops close, no zero-length walls).
2. **Migration v4→v5** — demo kitchen + saved projects round-trip identically. Tests first.
3. **Read path** — generalize `spatial-adapter.ts` + queries; editor/scene still render migrated
   single room with no visual regression.
4. **Coupling engine** — vertex/wall move → room reflow + foundation footprint + auto-weld/de-dupe
   (R1); unit-tested in isolation, no UI.
5. **Write ops** — move/add/split/join/level/link/lock through preview→apply; undo/redo intact (R7);
   ghost-preview delta available (R2).
6. **2D editor** — node/wall editing, split-to-branch, join-state UI, level switcher, snapping (R4),
   dimension-reference input (R3).
7. **3D scene** — walls-from-graph + level stacking; misalignment/gap flags (R5).
8. **Compliance hook** — `ComplianceNote` + note→jump-to-view loop + 1–2 placeholder rules (§6).

Steps 1–4 are pure model/logic (no visual risk) and land first. We commit + verify after each step.

---

## 9. Remaining minor decisions (non-blocking)

- **D2 — Rename:** defer cosmetic `KitchenProject`→`HouseProject` / kitchen-catalog renames to a
  later pass. *Recommend defer.*
- **D3 — Kitchen simulation:** keep it working through Phase 1 (cheap), decide its fate later.
  *Recommend keep.*
- **D4 — Phase 1 done-bar:** drag-node/wall + split-to-branch + join-state + level switcher +
  a demo 2-room / 2-floor house, with polish deferred.
