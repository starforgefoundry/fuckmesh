/** Cells this much larger than the limit still count as fitting. Matches native/src/plate_split.cpp. */
const SIZE_TOLERANCE_MM = 1e-3;

/** Equal cells covering [low, high], each at most maxCell wide, as the plate split cuts them. */
export function cellEdges(low: number, high: number, maxCell: number): number[] {
	const count = Math.max(1, Math.ceil((high - low - SIZE_TOLERANCE_MM) / maxCell));
	return Array.from({ length: count + 1 }, (_, i) => low + ((high - low) * i) / count);
}
