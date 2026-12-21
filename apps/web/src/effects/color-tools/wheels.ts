/**
 * Colour wheel maths. A wheel stores an RGB offset in [-1, 1]. Its puck
 * position is the chroma part (hue = angle, amount = radius); the mean of
 * the three channels is the wheel's brightness slider.
 */

const SQRT3_2 = Math.sqrt(3) / 2;

export interface WheelState {
	/** Puck position in the unit disc; +x is red, angles run through yellow, green, cyan, blue, magenta. */
	x: number;
	y: number;
	/** Brightness offset (mean of the channels). */
	luminance: number;
}

export function rgbToWheel([r, g, b]: [number, number, number]): WheelState {
	const luminance = (r + g + b) / 3;
	const x = (r - (g + b) / 2) / 1.5;
	const y = ((g - b) * SQRT3_2) / 1.5;
	return { x, y, luminance };
}

export function wheelToRgb({ x, y, luminance }: WheelState): [number, number, number] {
	const radius = Math.hypot(x, y);
	const scale = radius > 1 ? 1 / radius : 1;
	// Inverse of rgbToWheel: r = L + x, g + b = 3L - r, g - b = 1.5y / (sqrt(3)/2).
	const r = luminance + x * scale;
	const difference = (1.5 * y * scale) / SQRT3_2;
	const sum = 3 * luminance - r;
	return [clampUnit(r), clampUnit((sum + difference) / 2), clampUnit((sum - difference) / 2)];
}

const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));
