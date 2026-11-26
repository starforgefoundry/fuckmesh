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
