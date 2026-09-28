import type { PointMm } from '../../domain/project'

/**
 * Pure world-millimetre → screen-pixel transform for the building canvas, mirroring the
 * fit-to-bounds math the kitchen PlanCanvas uses (uniform scale, centred, fixed margin) so the
 * two views frame geometry the same way. Pure and DOM-free, so the mapping is unit-tested
 * directly.
 */

export interface CanvasSize {
  width: number
  height: number
}

export interface ViewBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface ViewTransform {
  pixelsPerMm: number
  originX: number
  originY: number
  toScreen(point: PointMm): { x: number; y: number }
  /** Inverse of {@link toScreen}: screen pixels back to world millimetres. */
  toWorld(x: number, y: number): PointMm
  /** Pixel length of a millimetre span (e.g. a wall thickness) at the current scale. */
  scale(lengthMm: number): number
}

export function computeViewTransform(bounds: ViewBounds, size: CanvasSize, margin = 44): ViewTransform {
  const spanX = Math.max(1, bounds.maxX - bounds.minX)
  const spanY = Math.max(1, bounds.maxY - bounds.minY)
  const pixelsPerMm = Math.max(
    0,
    Math.min((size.width - margin * 2) / spanX, (size.height - margin * 2) / spanY),
  )
  const originX = (size.width - (bounds.maxX - bounds.minX) * pixelsPerMm) / 2 - bounds.minX * pixelsPerMm
  const originY = (size.height - (bounds.maxY - bounds.minY) * pixelsPerMm) / 2 - bounds.minY * pixelsPerMm
  return {
    pixelsPerMm,
    originX,
    originY,
    toScreen: (point) => ({ x: originX + point.x * pixelsPerMm, y: originY + point.y * pixelsPerMm }),
    toWorld: (x, y) => (pixelsPerMm > 0 ? { x: (x - originX) / pixelsPerMm, y: (y - originY) / pixelsPerMm } : { x: 0, y: 0 }),
    scale: (lengthMm) => lengthMm * pixelsPerMm,
  }
}
