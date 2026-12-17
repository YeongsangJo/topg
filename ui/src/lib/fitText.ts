// Keep a label on one line by shrinking its font, never by hiding it (F16). Port of classic `shrinkToFit` (L940-946).
// The element should be `white-space: nowrap`. `box` is the element whose width is the limit (default: the element).
import { useLayoutEffect, type RefObject } from 'react';

// Shrinks the font in 0.5 px steps until the box no longer overflows, but never below `min` px.
// Returns true when everything fits.
export function fitOneLine(el: HTMLElement, min: number, box: HTMLElement = el): boolean {
  if (!box.clientWidth) return true;   // hidden or not laid out yet: leave the size alone (it would drop to the minimum)
  const overflows = () => box.scrollWidth > box.clientWidth + 1;
  el.style.fontSize = '';
  let size = parseFloat(getComputedStyle(el).fontSize);
  while (overflows() && size > min) el.style.fontSize = `${(size -= 0.5)}px`;
  return !overflows();
}

// React hook: fit `ref` (its own width is the limit) on mount, when `deps` change, when it resizes, and when the page font
// loads. Give the element a fixed width (100%) so that shrinking its text does not change its own box.
// No timers: ResizeObserver and the font-loading event only.
export function useFitOneLine(ref: RefObject<HTMLElement | null>, min: number, deps: unknown[] = []): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const run = () => fitOneLine(el, min);
    run();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run);
    ro?.observe(el);
    document.fonts?.addEventListener?.('loadingdone', run);
    return () => {
      ro?.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', run);
    };
  }, [ref, min, ...deps]);
}

// A row of controls that each set their own font size (the chips under the input): scale the chips down with CSS zoom
// until it fits on one line, never below `min`. Same triggers as useFitOneLine.
export function useZoomFit(ref: RefObject<HTMLElement | null>, min = 0.7, deps: unknown[] = []): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The chips are zoomed, not the row: a zoomed row would shrink its own width too and still overflow.
    // A wrapper marked data-zoom-skip is not zoomed itself (its width would shrink with it); its chips are.
    const kids = () => [...el.querySelectorAll(':scope > :not([data-zoom-skip]), [data-zoom-skip] > :not([data-zoom-skip])')] as HTMLElement[];
    const run = () => {
      if (!el.clientWidth) return;   // not laid out yet: a width of 0 read as "far too wide" and shrank the chips for a moment
      kids().forEach(k => { k.style.zoom = ''; });
      const over = el.scrollWidth / el.clientWidth;
      if (over > 1.002) kids().forEach(k => { k.style.zoom = String(Math.max(min, 1 / over)); });
    };
    run();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run);
    ro?.observe(el.parentElement ?? el);
    document.fonts?.addEventListener?.('loadingdone', run);
    return () => {
      ro?.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', run);
    };
  }, [ref, min, ...deps]);
}
