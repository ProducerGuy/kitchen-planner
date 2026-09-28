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
    scale: (lengthMm) => lengthMm * pixelsPerMm,
  }
}
