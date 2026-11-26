/** Cells this much larger than the limit still count as fitting. Matches native/src/plate_split.cpp. */
const SIZE_TOLERANCE_MM = 1e-3;
/** The most cells a cut may make. Matches MAX_CELLS in native/src/plate_split.cpp. */
export const MAX_CELLS = 10_000;

/** How many equal cells, each at most maxCell wide, cover [low, high]. */
export function cellCount(low: number, high: number, maxCell: number): number {
	return Math.max(1, Math.ceil((high - low - SIZE_TOLERANCE_MM) / maxCell));
}

/** Equal cells covering [low, high], each at most maxCell wide, as the plate split cuts them. */
export function cellEdges(low: number, high: number, maxCell: number): number[] {
	const count = cellCount(low, high, maxCell);
	if (!Number.isFinite(count) || count > MAX_CELLS) throw new RangeError(`${count} cells is more than ${MAX_CELLS}`);
	return Array.from({ length: count + 1 }, (_, i) => low + ((high - low) * i) / count);
}
