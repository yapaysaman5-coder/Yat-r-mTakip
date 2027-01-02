/** The shared value the heights are sent to: the UI thread reads it during a drag. */
interface Sink {
  set: (heights: Record<string, number>) => void;
}

/**
 * The measured heights of a draggable list's rows (key → height). The list is kept here, on the
 * JavaScript side, and sent whole: on a phone a shared value written from JavaScript lands later,
 * and until then reading it gives what it held before. Adding to what was read lost every row
 * measured in the same pass but the last, and then no row made room for the dragged one.
 */
export function createRowHeights(shared: Sink) {
  const known: Record<string, number> = {};
  return {
    measure(key: string, h: number) {
      if (known[key] === h) return;
      known[key] = h;
      shared.set({ ...known });
    },
    forget(key: string) {
      delete known[key];
      shared.set({ ...known });
    },
  };
}

export type RowHeights = ReturnType<typeof createRowHeights>;
