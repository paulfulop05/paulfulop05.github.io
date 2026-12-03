export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");

export function prefersStill() {
  return reducedQuery.matches || new URLSearchParams(location.search).has("still");
}
