# Home Planner

Full-house planning tool, forked from HotelOS's open-source commercial-kitchen planner (CalmKitchen / `kitchen-planner`) and being generalized from a single kitchen room into a complete house: multi-room / multi-floor modeling, code-aware electrical + plumbing (MEP), CAD interop, parametric edits, material takeoffs, and AR walkthroughs.

## Origin & licensing

- Forked from `github.com/hotelos-ai/kitchen-planner` (MIT). Upstream is a friend's project. We are free to modify; the upstream's competition-submission freeze does **not** apply to this fork.
- Currently **local-only** (`origin` still points at the personal fork `ProducerGuy/kitchen-planner`). Remote naming/repo decision is deferred.

## Stack

React 19 + TypeScript + Vite · Zustand (vanilla store) · Zod (canonical schema) · React Konva (2D plan editor) · React Three Fiber / Three.js (3D + walkthrough) · Vitest + Playwright · deploys as a static SPA.

Everything is **millimetre-native**; display units convert on the fly. Identical inputs + seeds produce identical results (deterministic sim).

## Architecture (key seams for the house/MEP work)

- **Canonical model**: `src/domain/project-schema.ts` (Zod, `schemaVersion`) is the source of truth; `src/domain/project.ts` mirrors it as TS types. A "room" is **not** first-class today — `Architecture` *is* the single room (one polygon). Multi-room/floor + walls-as-objects require a schema bump + migration in `src/state/persistence.ts`.
- **State**: `src/state/project-store.ts` — every mutation funnels through `applyOperations` → the WorkspaceFacade. Optimistic-concurrency `revision`, full-snapshot undo/redo, `variants[]` as design alternatives.
- **Write path**: `src/core/workspace/` (domain-bound operations, preview→apply two-phase commit in `workspace-facade.ts`). **Read/generic path**: `src/core/spatial/` + `core/commands/` + `core/queries/` is a domain-agnostic substrate (`SpatialProject<TItem,TScenario,TArchitecture>`) — the better long-term host for a generalized house model.
- **Catalog**: `src/domain/catalog/` — `placementRules.utilityRequirements` already enumerates electricity/gas/water/drainage/ventilation/compressed-air.
- **2D**: `src/features/editor/` (Konva layers). **3D**: `src/features/scene/` (visual registry `equipment-visual-registry.tsx`). Wire/pipe *runs* are polylines — a new model collection + layer/mesh, not `EquipmentItem`.
- **Export/takeoffs**: `src/webmcp/project-artifacts.ts` (`planSvg`, `equipmentScheduleCsv`) — the seed for DXF/IFC and material lists.

## Working rules

- Plan before building; get approval on the plan first. Discuss each fix and its ramifications before acting.
- Do exactly what's asked — no unrequested rebranding, layout changes, or rewiring.
- Never rewrite tests to pass; fix the actual code. Tests use real data.
- Commit + push working code immediately after verification. ProducerGuy is sole commit author (no Co-Authored-By lines).

## Commands

```bash
npm run dev    # Vite dev server
npm test       # Vitest
npm run lint   # ESLint
npm run build  # tsc -b && vite build
npm run e2e    # Playwright
```
