const MODEL_COLORS = [0x4f8fe8, 0xe8a04f, 0x5bbf7a, 0xc65bcf, 0x4cc3c9, 0xb8b04a, 0x8a7be0, 0xe07baa];
export const BROKEN_COLOR = 0xd94c4c;
export const CUT_LINE_COLOR = 0xff3366;

/** The color a model gets in the viewer, from its place in the list. */
export function modelColor(index: number): number {
	return MODEL_COLORS[index % MODEL_COLORS.length];
}

export function toCss(color: number): string {
	return `#${color.toString(16).padStart(6, '0')}`;
}

const PART_COLORS = [0x4f8fe8, 0xe8a04f, 0x5bbf7a, 0xc65bcf, 0xd9594c, 0x4cc3c9, 0xb8b04a, 0x8a7be0, 0xe07baa, 0x7be0b4];
export const PICKED_PART_COLOR = 0xffffff;
export const UNASSIGNED_COLOR = 0x555555;

/** The color of a part while splitting, from its place among the parts. */
export function partColor(index: number): number {
	return PART_COLORS[index % PART_COLORS.length];
}
