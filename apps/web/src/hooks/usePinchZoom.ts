import { useEffect, useRef, type RefObject } from 'react';
import { clampZoom, distance, pinchZoom, wheelZoom, type ZoomRange } from '../lib/zoom';

interface Options {
  value: number;
  onChange: (next: number) => void;
  range: ZoomRange;
}

/**
 * Makes one panel pinch-zoomable without zooming the whole page.
 *
 * - Touchscreens: two-finger pinch on the element.
 * - Trackpads / mouse: Ctrl+scroll (a trackpad pinch arrives as Ctrl+wheel).
 *
 * Why TouchEvents and not PointerEvents for the pinch: with pointer events,
 * if the first finger drifts before the second lands the browser decides it's
 * a scroll and fires `pointercancel`, killing the gesture. Touch events keep
 * flowing during a scroll, and calling preventDefault() on a two-finger
 * touchmove stops the browser from also scrolling/zooming the page.
 *
 * Listeners are registered in the capture phase so we see the gesture before
 * children that handle touches themselves (Monaco does).
 */
export function usePinchZoom<T extends HTMLElement>(ref: RefObject<T>, opts: Options) {
  // keep the latest options in a ref so the listeners (bound once) never go stale
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let start: { dist: number; zoom: number } | null = null;
    // unsnapped running total for Ctrl+wheel (see wheelZoom's comment)
    let wheelRaw = optsRef.current.value;
    const pt = (t: Touch) => ({ x: t.clientX, y: t.clientY });

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        start = { dist: distance(pt(e.touches[0]), pt(e.touches[1])), zoom: optsRef.current.value };
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault(); // we own this gesture: no page scroll, no page zoom
      const { range, value, onChange } = optsRef.current;
      const next = pinchZoom(start.zoom, start.dist, distance(pt(e.touches[0]), pt(e.touches[1])), range);
      if (next !== value) onChange(next);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) start = null;
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return; // plain scroll stays plain scroll
      e.preventDefault(); // otherwise the browser zooms the entire app
      const { range, value, onChange } = optsRef.current;
      // value changed elsewhere (A−/A+ buttons, a pinch)? resync first
      if (clampZoom(wheelRaw, range) !== value) wheelRaw = value;
      wheelRaw = wheelZoom(wheelRaw, e.deltaY, range);
      const next = clampZoom(wheelRaw, range);
      if (next !== value) onChange(next);
    };
    // Safari-only gesture events: block its native page zoom over this panel
    const onGesture = (e: Event) => e.preventDefault();

    const capture = { capture: true, passive: false } as const;
    el.addEventListener('touchstart', onTouchStart, capture);
    el.addEventListener('touchmove', onTouchMove, capture);
    el.addEventListener('touchend', onTouchEnd, capture);
    el.addEventListener('touchcancel', onTouchEnd, capture);
    el.addEventListener('wheel', onWheel, capture);
    el.addEventListener('gesturestart', onGesture, capture);
    return () => {
      el.removeEventListener('touchstart', onTouchStart, capture);
      el.removeEventListener('touchmove', onTouchMove, capture);
      el.removeEventListener('touchend', onTouchEnd, capture);
      el.removeEventListener('touchcancel', onTouchEnd, capture);
      el.removeEventListener('wheel', onWheel, capture);
      el.removeEventListener('gesturestart', onGesture, capture);
    };
  }, [ref]);
}
