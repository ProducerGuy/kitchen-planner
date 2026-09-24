# Home Planner — Roadmap

Forked from the HotelOS single-room kitchen planner; being generalized into a full-house
parametric planner. This file tracks the overall arc; the detailed, reviewable design for the
active phase lives in its own doc (see below).

## The core idea

The building is a **parametric, constraint-coupled model**, not a drawing. Elements anchor to
each other and move *in tandem*: extend a wall and the rooms it borders reflow, the foundation
under it extends, and the electrical/plumbing anchored to it stretches with it. Nothing
decouples on edit — it only flags an **error when the final resting position violates a code
rule**. Code compliance is a soft, on-demand review that returns notes linked to the exact
geometry that failed.

## Phases (dependency order)

| Phase | Goal | Status |
|---|---|---|
| **0** | Fork setup, rebrand to home-planner, known-good baseline | ✅ done |
| **1** | **Full-house model**: building → floors → rooms, walls as first-class objects, parametric coupling foundation, schema migration, 2D/3D updates | 🟢 model locked — design [`phase-1-house-model.md`](./phase-1-house-model.md) · build plan + test checkpoints [`phase-1-build-plan.md`](./phase-1-build-plan.md); ready to build |
| **2** | Electrical + plumbing (MEP): fixtures + wire/pipe runs, anchored to walls, US code rules first (jurisdiction-pluggable) | ⚪ queued |
| **3** | Parametric recompute on edit (wall-move → MEP/foundation follow) — mostly falls out of Phases 1–2 | ⚪ queued |
| **4** | Material takeoffs: concrete, conduit, cable, pipe, from the coupled model | ⚪ queued |
| **5** | CAD interop: DXF export near-term; IFC / Rhino round-trip after the house model exists | ⚪ queued |
| **6** | iPad + Apple Pencil: touch/pencil input, responsive canvas | ⚪ queued |
| **7** | AR walkthrough: WebXR browser AR; visionOS / iPhone-native via USDZ/IFC; Ray-Ban (far future) | ⚪ ideas |

## Code-compliance principle (applies from Phase 1 onward)

Every rule check returns a **note bound to entity IDs + a geometry reference** so the UI can
deep-link: click a note → jump to top-down view → the offending element is highlighted. The rules
engine is **jurisdiction-pluggable**; we ship **US (NEC + IPC/UPC)** first because that's what the
user builds against, with international rule sets addable later without touching the core.
