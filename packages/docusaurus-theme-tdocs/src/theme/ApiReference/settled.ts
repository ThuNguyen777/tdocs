// When is Scalar done drawing? It has no event for it: it lays its page out in several passes (measured 2026-12-16 on
// 1.69.0: four page heights within ~120 ms), and each pass moves what the reader is looking at.

/** Height unchanged for this long counts as done; Scalar's passes are at most ~80 ms apart on a desktop machine. */
const QUIET_MS = 150;
/** Shown after this long whatever happens, so a page that keeps changing height is never hidden for good. */
const LIMIT_MS = 2000;
/** One frame counts for at most this much: after a long blocking task the next pass may still be waiting its turn. */
const FRAME_CAP_MS = 50;

/** Calls `done` once when the element's height has stopped changing, or at the limit. Returns a function that cancels it. */
export function whenSettled(element: HTMLElement, done: () => void): () => void {
  const start = performance.now();
  let previous = start;
  let height = 0;
  let quiet = 0;
  let frame = requestAnimationFrame(function check() {
    const now = performance.now();
    const current = element.offsetHeight;
    quiet = current > 0 && current === height ? quiet + Math.min(now - previous, FRAME_CAP_MS) : 0;
    height = current;
    previous = now;
    if (quiet >= QUIET_MS || now - start >= LIMIT_MS) done();
    else frame = requestAnimationFrame(check);
  });
  return () => cancelAnimationFrame(frame);
}
