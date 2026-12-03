/**
 * Pure zoom math shared by every pinchable panel.
 *
 * Kept free of DOM/React so it can be unit-tested; the usePinchZoom hook
 * feeds it pointer positions and wheel deltas.
 */

export interface ZoomRange {
  min: number;
  max: number;
  /** round results to this step (1 for px font sizes, 0.05 for scale factors) */
  step: number;
}

export function clampZoom(value: number, { min, max, step }: ZoomRange): number {
  const snapped = Math.round(value / step) * step;
  // toFixed kills float noise like 1.1500000000000001 before clamping
  const clean = Number(snapped.toFixed(4));
  return Math.min(max, Math.max(min, clean));
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Pinch: zoom scales with how far the two fingers have spread relative to
 * where they started. Fingers twice as far apart → twice the zoom.
 */
export function pinchZoom(
  startZoom: number,
  startDist: number,
  currentDist: number,
  range: ZoomRange,
): number {
  if (startDist <= 0) return clampZoom(startZoom, range);
  return clampZoom(startZoom * (currentDist / startDist), range);
}

/**
 * Ctrl+wheel. Laptop trackpads report a pinch as a wheel event with ctrlKey
 * set, so this one path covers both "Ctrl+scroll" and trackpad pinch.
 * Negative deltaY = zoom in. Exponential so each notch feels the same size
 * whether you're at 50% or 200%.
 *
 * Returns an UNSNAPPED value (only clamped to min/max). A trackpad pinch fires
 * dozens of tiny deltas; the caller accumulates this raw value and snaps it
 * with clampZoom for display, so small deltas add up instead of being lost.
 */
export function wheelZoom(currentRaw: number, deltaY: number, { min, max }: ZoomRange): number {
  return Math.min(max, Math.max(min, currentRaw * Math.exp(-deltaY * 0.01)));
}

/** Editor zoom is a font size in px (DESIGN.md: zoomable 10–20px). */
export const FONT_ZOOM: ZoomRange = { min: 10, max: 20, step: 1 };
/** Other panels (file tree, agent chat, preview) zoom as a scale factor. */
export const PANEL_ZOOM: ZoomRange = { min: 0.6, max: 2, step: 0.05 };
