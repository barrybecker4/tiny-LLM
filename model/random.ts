// Repeatable randomness: the same seed always produces the same "random" choices,
// so anyone can reproduce exactly the stories (and later the model) that we got.

/** Returns a number from 0 up to, but not including, 1. */
export type Random = () => number;

/** A small, well-known random number generator called mulberry32. */
export function createRandom(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let bits = Math.imul(seed ^ (seed >>> 15), seed | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A whole number from low to high, including both ends. */
export function between(random: Random, low: number, high: number): number {
  return low + Math.floor(random() * (high - low + 1));
}

export function pick<T>(random: Random, items: readonly T[]): T {
  return items[between(random, 0, items.length - 1)];
}
