# Phase 1 — Build Plan (plain English + test checkpoints)

The **what/why** lives in [`phase-1-house-model.md`](./phase-1-house-model.md) (the locked design,
schema, and the R1–R7 fixes drawn from the incumbent-tool complaint research). **This** doc is the
**execution plan**: what each step does in plain terms, exactly **what you can test**, and **which
research-driven fix (R#) lands where** so nothing gets hand-waved.

Every step is committed when it's verified, so there's always a working save point to fall back to.

## The shape of it

We're teaching a one-room app to understand a whole **building**. The coupling that makes "drag a
wall and everything follows" possible has to be built underneath *first*, where there's nothing to
look at. So the first half is invisible foundation (your test = "nothing I already use broke"), and
the second half is the stuff you can click and play with.

## Progress

- [x] **Step 1 — New vocabulary** (`src/domain/building.ts`, `building-schema.ts`, `building.test.ts`). Additive only; live `projectSchema` untouched, so the app runs exactly as before. 18 new tests + full suite (786) green, build + lint clean. Fixes seeded: R3 (`dimensionRef`), R7 (structural invariants), R2 (`joinA/joinB`), R6 (`Divider`).
- [x] **Step 2 — Translate the kitchen** (`src/domain/architecture-to-building.ts`, `building-geometry.ts` + tests). Loss-checked `architectureToBuilding` / `buildingToArchitecture` converters; openings re-anchored to walls by real-world position (handles the seed's bounding-box fallback). Proven on the REAL seed kitchen: polygon, envelope, wall height, every opening span, door-swing hinge, pillars, and zones all preserved through a full round trip. Still additive — live `projectSchema` untouched. 795 suite green, build + lint clean.
- [ ] Step 3 — Read from the new model
- [x] **Step 4 — Coupling brain** (`src/domain/building-coupling.ts` + tests). Pure logic, off to the side (touches none of the ~100 files that read the live single-room field). `moveVertex` reflows rooms only — it deliberately does NOT auto-mutate the foundation (that would assert structure; wrong for cantilevers/setbacks). Foundation is an editable baseline; re-baselining it is an explicit opt-in action (`syncLinkedFoundations`) for Make it Real mode. `weldCoincidentVertices` fixes the invisible-gap problem (R1). Reorder note: done before the live-format cutover because that cutover would ripple through 100+ consumers and is deferred until the new editor/scene need it. 803 suite green, build + lint clean.
- [x] **Step 5 — Wire up edit commands** (`src/domain/building-operations.ts` + tests). Pure, deterministic operations the Step 6 editor will call: `addWall`, `splitWall` (split-to-branch, R2), `setJoinState` (R2), `addRoom`, `addDivider` (open-plan, R6), `addLevel` (blank or copy-and-link a floor, R5), `lockLevel` (breaks link + appends structural note). IDs supplied by caller (matches workspace convention). Each produces a schema-valid building or is a no-op on bad input. Still additive — no live-app files touched. 820 suite green, build + lint clean.
      - Sequencing: Step 3 (live-format cutover) rides with Step 6, per the documented deferral — it only earns its 100+ file risk once the new editor/scene consume the model.
- [ ] Step 6 — 2D editor comes alive (in progress; sub-steps below)
      - [x] 6.1 Store bridge — `src/state/building-selectors.ts`: `selectActiveBuilding` derives the building model from the live project (read-only, reference-cached, zero format/consumer change). 825 suite green, build + lint clean. Persisting new multi-room/floor data (optional `building` schema field) deferred to the sub-step where "add room" needs it.
      - [x] 6.2 Render the building read-only — `src/features/building/`: pure view-transform (`building-view-geometry.ts`) + pure geometry→pixels view-model (`building-view-model.ts`) + thin `BuildingCanvas.tsx` renderer (rooms, walls-by-thickness, openings, vertices). Self-contained beside PlanCanvas; not yet mounted in the app (mounting rides with 6.3 drag). 835 suite green, build + lint clean.
      - [x] 6.3 Drag corners, rooms reflow, persisted — interactive `BuildingCanvas` (draggable corner dots, live reflow via `moveVertex`), `BuildingWorkspace` container, `commit-vertex-move.ts` (reflow -> buildingToArchitecture -> persist on active variant, undoable), mounted in `PlanWorkspace` behind a "Building view (beta)" toggle. Inverse `toWorld` transform added. 839 suite green, build + lint clean. FIRST user-testable point.
      - [ ] 6.4 Build tools: split-to-branch, add room/wall
      - [ ] 6.5 Floors: level switcher, add floor, underlay
      - [ ] 6.6 Dream/Make-it-Real mode toggle
- [ ] Step 7 — See it in 3D & walk it
- [ ] Step 8 — Prove the code-review loop

## Half 1 — Invisible foundation (your test: "did anything break?")

| Step | In plain English | What YOU test | Fixes baked in |
|---|---|---|---|
| **1. New vocabulary** | Define what a wall, room, floor, and building *are* in the app's memory (schema v5 + types). Nothing on screen. | Automated tests green (I show you). | R3 (walls carry a dimension-reference), R7 (invariants: no zero-length walls / dup corners) |
| **2. Translate the kitchen** | Auto-convert the existing demo kitchen + any saved projects to the new format. | **Open the app — the kitchen must look & behave EXACTLY as today.** First real hands-on check. | R7 (non-destructive, byte-identical round-trip) |
| **3. Read from the new model** | The screen still shows the same kitchen, now sourced from the new building model. | Same as step 2 — "still works like before?" | — |
| **4. The coupling brain** | The behind-the-scenes logic: wall moves → rooms reflow (foundation left alone — it's an editable baseline, not auto-asserted), plus auto-fixing tiny gaps and stray corners. | Automated tests green (I show you); still no UI. | **R1** (auto-weld gaps, de-dupe corners, never fail silently) |
| **5. Wire up edit commands** | The building *can* now add/split/move walls, add floors, set join-states — but no buttons yet. | Automated tests green. | **R2** (join-state + ghost-preview of what moves), R7 (every op undoable) |

Half 1 is quiet from your side on purpose — you're confirming *nothing changed* rather than seeing
*something new*. That's the house-on-rock part.

## Half 2 — Stuff you can actually touch

| Step | In plain English | What YOU test | Fixes baked in |
|---|---|---|---|
| **6. 2D editor comes alive** | Grab a wall and slide it; tap a wall to branch off a new room; add rooms; switch floors. Snapping and dimension-typing behave as designed. | **The big one.** I hand you a 2-room layout — drag it, split walls, add a room, switch floors, try to break it. | **R2** (visible join / one-click detach), **R3** (type the *inside* dimension), **R4** (snapping that doesn't fight you), **R6** (open-plan dividers, no fake walls), R1 (one-click "close this gap") |
| **7. See it in 3D & walk it** | The multi-room, multi-floor house renders in 3D; floors stacked; walkthrough works. | Open 3D, walk through the house you built. | **R5** (flags floor misalignment / inter-floor gaps) |
| **8. Prove the code-review loop** | Add 1–2 placeholder rules (e.g. min hallway width). Hit "review," click a warning, watch it jump to the exact spot in top-down view. | Click a compliance note → it selects the geometry and frames it. | Proves the §6 pipeline before real US rules load in Phase 2 |

## Testing rhythm

- Run `npm run dev` → opens in your browser. At every testable point I stop and tell you **exactly
  what to try**.
- First step you can meaningfully *play* with is **Step 6**. Before that, your test is "did anything
  I rely on break?" — and I never advance on a broken step.
- Commit after every verified step = always a working fallback.

## Where each of the 7 research fixes lives (cross-check)

- **R1** gap-welding / never-fail-silent rooms → Steps 4 (logic) + 6 (UI affordance)
- **R2** visible join-state + detach + ghost-preview → Steps 5 (logic) + 6 (UI)
- **R3** selectable inside/center/outside dimension → Steps 1 (data) + 6 (input)
- **R4** axis-independent snapping + suppress → Step 6
- **R5** live-linked floors, drift/gap flags → Steps 4 (link logic) + 7 (flags)
- **R6** open-plan dividers → Steps 1 (data) + 6 (UI)
- **R7** undoable ops, no corrupt state, round-trip → Steps 1, 2, 5
