import type { ColorOp } from "./color-matrix";

const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** Maps brightness onto a ramp from `dark` to `light` (classic duotone). */
function duotone(
	dark: [number, number, number],
	light: [number, number, number],
): ColorOp {
	const row = (channel: 0 | 1 | 2): [number, number, number, number] => {
		const span = light[channel] - dark[channel];
		return [span * LUMA[0], span * LUMA[1], span * LUMA[2], dark[channel]];
	};
	return { op: "mix", matrix: [row(0), row(1), row(2)] };
}

/**
 * Original filter looks. Each is a short recipe of colour ops; they are
 * composed into one matrix at load time.
 */
export interface FilterPreset {
	id: string;
	name: string;
	group:
		| "Natural"
		| "Portrait"
		| "Film"
		| "Cinematic"
		| "Vintage"
		| "Mono"
		| "Scenery"
		| "Food"
		| "Stylized";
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

	// Additions modelled on the standard look categories other editors ship
	// (film process emulation, cinematic grades, duotones). Original recipes.

	// Natural
	{ id: "natural", name: "Natural", group: "Natural", ops: [{ op: "contrast", amount: 1.04 }, { op: "saturation", amount: 1.04 }, { op: "warmth", amount: 0.02 }] },
	{ id: "clean", name: "Clean", group: "Natural", ops: [{ op: "brightness", amount: 0.03 }, { op: "contrast", amount: 1.1 }, { op: "warmth", amount: -0.02 }] },
	{ id: "dewy", name: "Dewy", group: "Natural", ops: [{ op: "contrast", amount: 0.92 }, { op: "lift", r: 0.02, g: 0.03, b: 0.04 }, { op: "saturation", amount: 1.05 }] },

	// Portrait
	{ id: "rosy", name: "Rosy", group: "Portrait", ops: [{ op: "gain", r: 1.05, g: 0.98, b: 1.0 }, { op: "tint", amount: 0.03 }, { op: "brightness", amount: 0.03 }] },
	{ id: "bronze", name: "Bronze", group: "Portrait", ops: [{ op: "warmth", amount: 0.1 }, { op: "contrast", amount: 1.08 }, { op: "saturation", amount: 0.92 }] },
	{ id: "milk", name: "Milk", group: "Portrait", ops: [{ op: "contrast", amount: 0.85 }, { op: "brightness", amount: 0.07 }, { op: "saturation", amount: 0.8 }] },

	// Film
	{ id: "bleach-bypass", name: "Bleach Bypass", group: "Film", ops: [{ op: "saturation", amount: 0.45 }, { op: "contrast", amount: 1.28 }, { op: "brightness", amount: -0.02 }] },
	{ id: "cross-process", name: "Cross Process", group: "Film", ops: [{ op: "mix", matrix: [[1.05, 0.05, -0.05, 0.0], [0.0, 1.1, -0.05, 0.02], [-0.05, 0.0, 0.85, 0.08]] }, { op: "contrast", amount: 1.15 }, { op: "saturation", amount: 1.15 }] },
	{ id: "two-strip", name: "Two-Strip", group: "Film", ops: [{ op: "mix", matrix: [[1, 0, 0, 0], [0, 0.55, 0.45, 0], [0, 0.55, 0.45, 0]] }, { op: "contrast", amount: 1.05 }] },
	{ id: "three-strip", name: "Three-Strip", group: "Film", ops: [{ op: "saturation", amount: 1.4 }, { op: "contrast", amount: 1.12 }, { op: "warmth", amount: 0.03 }] },
	{ id: "matte", name: "Matte", group: "Film", ops: [{ op: "contrast", amount: 0.82 }, { op: "lift", r: 0.06, g: 0.06, b: 0.06 }, { op: "saturation", amount: 0.9 }] },
	{ id: "expired", name: "Expired", group: "Film", ops: [{ op: "lift", r: 0.05, g: 0.02, b: 0.06 }, { op: "gain", r: 1.0, g: 1.05, b: 0.92 }, { op: "contrast", amount: 0.9 }] },

	// Cinematic
	{ id: "blockbuster", name: "Blockbuster", group: "Cinematic", ops: [{ op: "mix", matrix: [[1.2, -0.1, -0.1, 0.0], [-0.06, 1.08, -0.02, 0.0], [-0.12, -0.02, 1.14, 0.06]] }, { op: "contrast", amount: 1.15 }] },
	{ id: "day-for-night", name: "Day for Night", group: "Cinematic", ops: [{ op: "saturation", amount: 0.45 }, { op: "gain", r: 0.65, g: 0.78, b: 1.0 }, { op: "brightness", amount: -0.12 }] },
	{ id: "moody", name: "Moody", group: "Cinematic", ops: [{ op: "contrast", amount: 1.15 }, { op: "saturation", amount: 0.7 }, { op: "lift", r: 0.0, g: 0.02, b: 0.04 }] },
	{ id: "western", name: "Western", group: "Cinematic", ops: [{ op: "warmth", amount: 0.18 }, { op: "saturation", amount: 0.7 }, { op: "contrast", amount: 1.12 }] },
	{ id: "neo-green", name: "Neo Green", group: "Cinematic", ops: [{ op: "gain", r: 0.88, g: 1.08, b: 0.9 }, { op: "saturation", amount: 0.8 }, { op: "contrast", amount: 1.12 }] },
	{ id: "arctic", name: "Arctic", group: "Cinematic", ops: [{ op: "warmth", amount: -0.15 }, { op: "brightness", amount: 0.04 }, { op: "saturation", amount: 0.8 }] },

	// Vintage
	{ id: "super-eight", name: "Super 8", group: "Vintage", ops: [{ op: "warmth", amount: 0.12 }, { op: "contrast", amount: 1.1 }, { op: "lift", r: 0.04, g: 0.02, b: 0.0 }, { op: "saturation", amount: 1.1 }] },
	{ id: "faded-print", name: "Faded Print", group: "Vintage", ops: [{ op: "saturation", amount: 0.6 }, { op: "lift", r: 0.08, g: 0.06, b: 0.05 }, { op: "contrast", amount: 0.8 }] },
	{ id: "postcard", name: "Postcard", group: "Vintage", ops: [{ op: "gain", r: 1.05, g: 1.02, b: 0.85 }, { op: "lift", r: 0.02, g: 0.04, b: 0.06 }, { op: "saturation", amount: 1.1 }] },

	// Mono
	{ id: "selenium", name: "Selenium", group: "Mono", ops: [{ op: "saturation", amount: 0 }, { op: "gain", r: 1.02, g: 0.96, b: 1.0 }, { op: "contrast", amount: 1.1 }] },
	{ id: "ink", name: "Ink", group: "Mono", ops: [{ op: "saturation", amount: 0 }, { op: "contrast", amount: 1.6 }] },
	{ id: "high-key", name: "High Key", group: "Mono", ops: [{ op: "saturation", amount: 0 }, { op: "brightness", amount: 0.15 }, { op: "contrast", amount: 0.8 }] },

	// Scenery
	{ id: "forest", name: "Forest", group: "Scenery", ops: [{ op: "gain", r: 0.94, g: 1.08, b: 0.94 }, { op: "contrast", amount: 1.06 }, { op: "saturation", amount: 1.1 }] },
	{ id: "autumn", name: "Autumn", group: "Scenery", ops: [{ op: "warmth", amount: 0.15 }, { op: "gain", r: 1.04, g: 0.98, b: 0.9 }, { op: "saturation", amount: 1.2 }] },
	{ id: "ocean", name: "Ocean", group: "Scenery", ops: [{ op: "warmth", amount: -0.08 }, { op: "gain", r: 0.92, g: 1.02, b: 1.08 }, { op: "saturation", amount: 1.2 }] },
	{ id: "sunset", name: "Sunset", group: "Scenery", ops: [{ op: "warmth", amount: 0.2 }, { op: "tint", amount: 0.04 }, { op: "contrast", amount: 1.08 }] },

	// Food
	{ id: "bakery", name: "Bakery", group: "Food", ops: [{ op: "warmth", amount: 0.12 }, { op: "brightness", amount: 0.04 }, { op: "contrast", amount: 1.05 }] },
	{ id: "zest", name: "Zest", group: "Food", ops: [{ op: "saturation", amount: 1.3 }, { op: "gain", r: 1.02, g: 1.04, b: 0.94 }] },

	// Stylized
	{ id: "pop", name: "Pop", group: "Stylized", ops: [{ op: "saturation", amount: 1.6 }, { op: "contrast", amount: 1.2 }] },
	{ id: "infrared", name: "Infrared", group: "Stylized", ops: [{ op: "mix", matrix: [[0.1, 0.9, 0.0, 0.0], [0.6, 0.3, 0.1, 0.0], [0.0, 0.2, 0.8, 0.0]] }, { op: "contrast", amount: 1.1 }] },
	{ id: "cyber", name: "Cyber", group: "Stylized", ops: [{ op: "gain", r: 1.12, g: 0.88, b: 1.18 }, { op: "contrast", amount: 1.18 }, { op: "lift", r: 0.02, g: 0.0, b: 0.06 }] },
	{ id: "duotone-blue", name: "Duotone Blue", group: "Stylized", ops: [duotone([0.05, 0.08, 0.3], [0.75, 0.95, 1.0])] },
	{ id: "duotone-rose", name: "Duotone Rose", group: "Stylized", ops: [duotone([0.25, 0.04, 0.2], [1.0, 0.82, 0.72])] },
	{ id: "duotone-lime", name: "Duotone Lime", group: "Stylized", ops: [duotone([0.08, 0.12, 0.2], [0.85, 1.0, 0.45])] },
	{ id: "negative", name: "Negative", group: "Stylized", ops: [{ op: "mix", matrix: [[-1, 0, 0, 1], [0, -1, 0, 1], [0, 0, -1, 1]] }] },
];
