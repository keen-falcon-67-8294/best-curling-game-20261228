// Deterministic seeded random numbers. Every random choice in Button & Broom
// (ice pebble, AI execution error, the opening coin toss, crowd sparkle) draws
// from one of these generators, so a given ?seed= always plays the same match
// and the staged screenshots are reproducible frame for frame.

/** Hash any string/number seed into a 32-bit unsigned integer. */
export function hashSeed(seed) {
  const text = String(seed ?? 'button-and-broom');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final avalanche so nearby seeds ("1", "2") diverge immediately.
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Mulberry32: tiny, fast, good enough distribution for a parlour of ice. */
export function makeRng(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Float in [min, max). */
    range(min, max) {
      return min + next() * (max - min);
    },
    /** Integer in [min, max] inclusive. */
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    /** Approximately normal sample (sum of uniforms), mean 0, sd ~1. */
    gauss() {
      return (next() + next() + next() + next() - 2) * 1.4142;
    },
    chance(p) {
      return next() < p;
    },
    shuffle(list) {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}
