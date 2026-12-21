import type { ColorOp } from "./color-matrix";

/**
 * Original filter looks. Each is a short recipe of colour ops; they are
 * composed into one matrix at load time.
 */
export interface FilterPreset {
	id: string;
	name: string;
	group: "Natural" | "Portrait" | "Film" | "Cinematic" | "Vintage" | "Mono" | "Scenery" | "Food";
	ops: ColorOp[];
}

export const FILTER_PRESETS: FilterPreset[] = [
	// Natural
	{ id: "clear", name: "Clear", group: "Natural", ops: [{ op: "contrast", amount: 1.08 }, { op: "saturation", amount: 1.1 }] },
	{ id: "bright", name: "Bright", group: "Natural", ops: [{ op: "brightness", amount: 0.06 }, { op: "saturation", amount: 1.05 }] },
	{ id: "crisp", name: "Crisp", group: "Natural", ops: [{ op: "contrast", amount: 1.18 }, { op: "saturation", amount: 1.15 }] },
	{ id: "soft", name: "Soft", group: "Natural", ops: [{ op: "contrast", amount: 0.88 }, { op: "brightness", amount: 0.03 }] },

	// Portrait
	{ id: "glow", name: "Glow", group: "Portrait", ops: [{ op: "warmth", amount: 0.05 }, { op: "brightness", amount: 0.05 }, { op: "contrast", amount: 0.94 }] },
	{ id: "peach", name: "Peach", group: "Portrait", ops: [{ op: "gain", r: 1.06, g: 1.0, b: 0.96 }, { op: "lift", r: 0.03, g: 0.01, b: 0.02 }] },
	{ id: "porcelain", name: "Porcelain", group: "Portrait", ops: [{ op: "saturation", amount: 0.85 }, { op: "brightness", amount: 0.06 }, { op: "warmth", amount: -0.02 }] },
	{ id: "blush", name: "Blush", group: "Portrait", ops: [{ op: "tint", amount: 0.04 }, { op: "warmth", amount: 0.03 }] },

	// Film
	{ id: "film-warm", name: "Film Warm", group: "Film", ops: [{ op: "contrast", amount: 0.9 }, { op: "lift", r: 0.05, g: 0.04, b: 0.02 }, { op: "warmth", amount: 0.06 }] },
	{ id: "film-cool", name: "Film Cool", group: "Film", ops: [{ op: "contrast", amount: 0.9 }, { op: "lift", r: 0.02, g: 0.04, b: 0.06 }, { op: "warmth", amount: -0.05 }] },
	{ id: "faded", name: "Faded", group: "Film", ops: [{ op: "contrast", amount: 0.78 }, { op: "saturation", amount: 0.8 }, { op: "brightness", amount: 0.04 }] },
	{ id: "chrome", name: "Chrome", group: "Film", ops: [{ op: "contrast", amount: 1.15 }, { op: "saturation", amount: 0.85 }, { op: "gain", r: 1.02, g: 1.0, b: 1.04 }] },

	// Cinematic
	{ id: "teal-orange", name: "Teal & Orange", group: "Cinematic", ops: [{ op: "mix", matrix: [[1.12, -0.06, -0.06, 0.0], [-0.04, 1.04, 0.0, 0.0], [-0.08, 0.0, 1.08, 0.04]] }, { op: "contrast", amount: 1.08 }] },
	{ id: "night", name: "Night", group: "Cinematic", ops: [{ op: "brightness", amount: -0.06 }, { op: "gain", r: 0.9, g: 0.97, b: 1.1 }, { op: "saturation", amount: 0.8 }] },
	{ id: "drama", name: "Drama", group: "Cinematic", ops: [{ op: "contrast", amount: 1.3 }, { op: "saturation", amount: 0.75 }] },
	{ id: "dune", name: "Dune", group: "Cinematic", ops: [{ op: "warmth", amount: 0.12 }, { op: "saturation", amount: 0.85 }, { op: "contrast", amount: 1.1 }] },

	// Vintage
	{ id: "sepia", name: "Sepia", group: "Vintage", ops: [{ op: "sepia" }] },
	{ id: "polaroid", name: "Instant", group: "Vintage", ops: [{ op: "contrast", amount: 0.88 }, { op: "lift", r: 0.06, g: 0.05, b: 0.02 }, { op: "gain", r: 1.04, g: 1.0, b: 0.9 }] },
	{ id: "retro-green", name: "Retro Green", group: "Vintage", ops: [{ op: "gain", r: 0.96, g: 1.04, b: 0.92 }, { op: "lift", r: 0.02, g: 0.05, b: 0.03 }, { op: "saturation", amount: 0.85 }] },
	{ id: "seventies", name: "Seventies", group: "Vintage", ops: [{ op: "warmth", amount: 0.1 }, { op: "lift", r: 0.05, g: 0.03, b: 0.0 }, { op: "contrast", amount: 0.92 }] },

	// Mono
	{ id: "mono", name: "Mono", group: "Mono", ops: [{ op: "saturation", amount: 0 }] },
	{ id: "noir", name: "Noir", group: "Mono", ops: [{ op: "saturation", amount: 0 }, { op: "contrast", amount: 1.35 }] },
	{ id: "silver", name: "Silver", group: "Mono", ops: [{ op: "saturation", amount: 0 }, { op: "contrast", amount: 0.85 }, { op: "brightness", amount: 0.05 }] },
	{ id: "cyanotype", name: "Cyanotype", group: "Mono", ops: [{ op: "saturation", amount: 0 }, { op: "gain", r: 0.75, g: 0.92, b: 1.15 }] },

	// Scenery
	{ id: "vivid", name: "Vivid", group: "Scenery", ops: [{ op: "saturation", amount: 1.35 }, { op: "contrast", amount: 1.08 }] },
	{ id: "lush", name: "Lush", group: "Scenery", ops: [{ op: "gain", r: 0.97, g: 1.06, b: 0.98 }, { op: "saturation", amount: 1.2 }] },
	{ id: "azure", name: "Azure", group: "Scenery", ops: [{ op: "gain", r: 0.95, g: 1.0, b: 1.08 }, { op: "saturation", amount: 1.15 }] },
	{ id: "golden-hour", name: "Golden Hour", group: "Scenery", ops: [{ op: "warmth", amount: 0.14 }, { op: "brightness", amount: 0.03 }, { op: "saturation", amount: 1.1 }] },

	// Food
	{ id: "fresh", name: "Fresh", group: "Food", ops: [{ op: "saturation", amount: 1.2 }, { op: "brightness", amount: 0.04 }, { op: "warmth", amount: 0.03 }] },
	{ id: "savory", name: "Savory", group: "Food", ops: [{ op: "warmth", amount: 0.08 }, { op: "contrast", amount: 1.1 }, { op: "saturation", amount: 1.12 }] },
	{ id: "sweet", name: "Sweet", group: "Food", ops: [{ op: "tint", amount: 0.03 }, { op: "brightness", amount: 0.05 }, { op: "saturation", amount: 1.1 }] },
	{ id: "cafe", name: "Cafe", group: "Food", ops: [{ op: "warmth", amount: 0.09 }, { op: "contrast", amount: 0.95 }, { op: "lift", r: 0.03, g: 0.02, b: 0.0 }] },
];
