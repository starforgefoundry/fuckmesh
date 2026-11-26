import { cellCount, MAX_CELLS } from '../mesh/plate-grid';

export enum LengthUnit {
	INCH = 'in',
	MM = 'mm'
}

export enum BedPreset {
	P1S = 'P1S',
	H2S = 'H2S',
	CUSTOM = 'Custom'
}

const MM_PER_UNIT: Record<LengthUnit, number> = { [LengthUnit.INCH]: 25.4, [LengthUnit.MM]: 1 };
const PRESET_SIZES_INCHES: Record<Exclude<BedPreset, BedPreset.CUSTOM>, { width: number; depth: number }> = {
	[BedPreset.P1S]: { width: 9, depth: 9 },
	[BedPreset.H2S]: { width: 12, depth: 13 }
};
const DEFAULT_PRESET = BedPreset.P1S;
const STORAGE_KEY = 'fuckmesh.plate';
/** Matches MIN_CELL_MM in native/src/plate_split.cpp. */
const MIN_CHUNK_MM = 1;

interface StoredPlate {
	width: number;
	depth: number;
	unit: LengthUnit;
	preset: BedPreset;
}

function load(): StoredPlate {
	const fallback = { ...PRESET_SIZES_INCHES[DEFAULT_PRESET], unit: LengthUnit.INCH, preset: DEFAULT_PRESET };
	try {
		const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
		if (!stored || !Object.values(LengthUnit).includes(stored.unit)) return fallback;
		return { ...stored, preset: Object.values(BedPreset).includes(stored.preset) ? stored.preset : BedPreset.CUSTOM };
	} catch {
		return fallback;
	}
}

/** The largest X by Y a chunk may have, entered in the user's unit. */
export class PlateSettings {
	width = $state(PRESET_SIZES_INCHES[DEFAULT_PRESET].width);
	depth = $state(PRESET_SIZES_INCHES[DEFAULT_PRESET].depth);
	unit = $state(LengthUnit.INCH);
	preset = $state(DEFAULT_PRESET);

	widthMm = $derived(this.width * MM_PER_UNIT[this.unit]);
	depthMm = $derived(this.depth * MM_PER_UNIT[this.unit]);
	valid = $derived(
		Number.isFinite(this.widthMm) && Number.isFinite(this.depthMm) && this.widthMm >= MIN_CHUNK_MM && this.depthMm >= MIN_CHUNK_MM
	);

	constructor() {
		Object.assign(this, load());
		$effect.root(() => {
			$effect(() => {
				const stored: StoredPlate = { width: this.width, depth: this.depth, unit: this.unit, preset: this.preset };
				try {
					localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
				} catch {
					// Private windows may refuse storage; the setting just isn't remembered.
				}
			});
		});
	}

	setPreset(preset: BedPreset) {
		this.preset = preset;
		if (preset === BedPreset.CUSTOM) return;
		const size = PRESET_SIZES_INCHES[preset];
		this.width = this.toUnit(size.width * MM_PER_UNIT[LengthUnit.INCH]);
		this.depth = this.toUnit(size.depth * MM_PER_UNIT[LengthUnit.INCH]);
	}

	setWidth(width: number) {
		this.width = width;
		this.preset = BedPreset.CUSTOM;
	}

	setDepth(depth: number) {
		this.depth = depth;
		this.preset = BedPreset.CUSTOM;
	}

	setUnit(unit: LengthUnit) {
		const factor = MM_PER_UNIT[this.unit] / MM_PER_UNIT[unit];
		this.width = round(this.width * factor);
		this.depth = round(this.depth * factor);
		this.unit = unit;
	}

	/** The cells a cut would make over these bounds; empty cells are dropped when cutting. */
	gridFor(bounds: { min: number[]; max: number[] }): { columns: number; rows: number; tooMany: boolean } {
		const columns = cellCount(bounds.min[0], bounds.max[0], this.widthMm);
		const rows = cellCount(bounds.min[1], bounds.max[1], this.depthMm);
		return { columns, rows, tooMany: !(columns * rows <= MAX_CELLS) };
	}

	toUnit(mm: number): number {
		return round(mm / MM_PER_UNIT[this.unit]);
	}

	format(mm: number): string {
		return `${this.toUnit(mm)} ${this.unit}`;
	}
}

const DISPLAY_DECIMALS = 100;
function round(value: number): number {
	return Math.round(value * DISPLAY_DECIMALS) / DISPLAY_DECIMALS;
}
