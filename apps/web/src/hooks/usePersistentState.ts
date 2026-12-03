import { useEffect, useState } from 'react';

/**
 * useState that survives reloads via localStorage.
 *
 * Stopgap: DESIGN.md wants layout prefs in the `Setting` table so they follow
 * you across devices. localStorage is per-browser, which is fine until then.
 */
export function usePersistentState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });

  // re-read when the key changes (e.g. per-project preview URL)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      setValue(raw === null ? initial : (JSON.parse(raw) as T));
    } catch {
      setValue(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const set = (v: T) => {
    setValue(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* storage full / private mode — keep the in-memory value */
    }
  };
  return [value, set];
}
