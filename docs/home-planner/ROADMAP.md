# Home Planner — Roadmap

Forked from the HotelOS single-room kitchen planner; being generalized into a full-house
parametric planner. This file tracks the overall arc; the detailed, reviewable design for the
active phase lives in its own doc (see below).

## The core idea

The building is a **parametric, constraint-coupled model**, not a drawing, worked in two modes:

- **Dream mode** — design freely. Elements anchor to each other and move *in tandem*: extend a
  wall and the rooms it borders reflow. A basic foundation baseline exists to build off but is
  fully editable and never asserted as engineered fact.
- **Make it Real mode** — layer realism (load-bearing walls, foundation, framing, code checks) as
  a separate `proposed → confirmed` layer that references the design. The app proposes; a human
  confirms. Divergence (e.g. a cantilever past the foundation) is a **flag for attention**, never
  a silent auto-fix. Code compliance is a soft, on-demand review returning notes linked to the
  exact geometry that failed.

One model, two audiences: the hobbyist can stay in Dream forever; the builder/architect/engineer/
trades get realism and trustworthy handoff. Realism is opt-in, never a toll gate.

## Phases (dependency order)

Status vocabulary: DOCUMENTED / PROVEN / PARTIAL / UNKNOWN / RESOLVE_LATER.

| Phase | Goal | Status |
|---|---|---|
| **0** | Fork setup, rebrand to home-planner, known-good baseline | PROVEN |
| **1** | **Full-house model**: building → floors → rooms, walls as first-class objects, Dream/Make-it-Real modes, schema migration, 2D/3D updates | PARTIAL — model DOCUMENTED (design [`phase-1-house-model.md`](./phase-1-house-model.md), build plan [`phase-1-build-plan.md`](./phase-1-build-plan.md)); steps 1, 2, 4 PROVEN on branch |
| **2** | Electrical + plumbing (MEP): fixtures + wire/pipe runs, anchored to walls, US code rules first (jurisdiction-pluggable) | RESOLVE_LATER |
| **3** | Parametric recompute on edit (wall-move → MEP follow; structure divergence flagged in Make it Real) — mostly falls out of Phases 1–2 | RESOLVE_LATER |
| **4** | Material takeoffs: concrete, conduit, cable, pipe, from the coupled model; per-trade sheets | RESOLVE_LATER |
| **5** | CAD interop: DXF export near-term; IFC / Rhino round-trip after the house model exists | RESOLVE_LATER |
| **6** | iPad + Apple Pencil: touch/pencil input, responsive canvas | RESOLVE_LATER |
| **7** | AR walkthrough: WebXR browser AR; visionOS / iPhone-native via USDZ/IFC; Ray-Ban (far future) | RESOLVE_LATER |

## Code-compliance principle (applies from Phase 1 onward)

Every rule check returns a **note bound to entity IDs + a geometry reference** so the UI can
deep-link: click a note → jump to top-down view → the offending element is highlighted. The rules
engine is **jurisdiction-pluggable**; we ship **US (NEC + IPC/UPC)** first because that's what the
user builds against, with international rule sets addable later without touching the core.
