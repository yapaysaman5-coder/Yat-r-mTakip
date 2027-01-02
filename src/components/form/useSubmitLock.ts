import { useRef, useState } from 'react';

/**
 * One save per form: a second tap must not write a second record. `take` is false while a
 * save runs; `release` is called only when it failed (a saved form is closing).
 */
export function useSubmitLock() {
  const taken = useRef(false);
  const [busy, setBusy] = useState(false);
  return {
    busy,
    take: () => {
      if (taken.current) return false;
      taken.current = true;
      setBusy(true);
      return true;
    },
    release: () => {
      taken.current = false;
      setBusy(false);
    },
  };
}
