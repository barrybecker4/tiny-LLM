import type { Shape } from "../../model/transformer.ts";

/** Small enough to train quickly, with multiple layers and attention heads. */
export const SMALL: Shape = { size: 16, layers: 2, heads: 4, detectors: 16, fades: [1, 0] };
