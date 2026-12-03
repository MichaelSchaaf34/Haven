import { useEffect, useState } from 'react';

/** Live boolean for a CSS media query, e.g. useMediaQuery('(max-width: 760px)'). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** Phone breakpoint: below this, Haven shows one panel at a time + a bottom nav. */
export const MOBILE_QUERY = '(max-width: 760px)';
