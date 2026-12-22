/** Sizes offered for GIFs and pictures, by their shorter side. */
const SHORT_SIDES = [1080, 720, 480, 320, 240] as const;

export const GIF_FPS_VALUES = [10, 15, 20, 25, 30, 50] as const;

export interface Size {
	width: number;
	height: number;
}

/** The shorter sides that are smaller than the project itself. */
export function smallerSides({ width, height }: Size): number[] {
	const side = Math.min(width, height);
	return SHORT_SIDES.filter((option) => option < side);
}

/** A size with the project's shape and the given shorter side. Never larger. */
export function scaleToShortSide({
	width,
	height,
	shortSide,
}: Size & { shortSide?: number }): Size {
	const scale = Math.min(1, (shortSide ?? Infinity) / Math.min(width, height));
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale)),
	};
}

/**
 * Turns a frame drawn on black, plus the same frame's opacity as grey, into a
 * see-through picture. Writes into `color`.
 */
export function applyAlpha({
	color,
	alpha,
}: {
	color: Uint8ClampedArray;
	alpha: Uint8ClampedArray;
}): void {
	for (let at = 0; at < color.length; at += 4) {
		const opacity = alpha[at];
		if (opacity > 0 && opacity < 255) {
			// Drawn on black, colours are dimmed by their opacity. Undo that.
			color[at] = (color[at] * 255) / opacity;
			color[at + 1] = (color[at + 1] * 255) / opacity;
			color[at + 2] = (color[at + 2] * 255) / opacity;
		}
		color[at + 3] = opacity;
	}
}

/** frame-00001.png, with enough digits for the files to sort in order. */
export function frameFileName({
	index,
	count,
}: {
	index: number;
	count: number;
}): string {
	const digits = Math.max(5, String(count).length);
	return `frame-${String(index + 1).padStart(digits, "0")}.png`;
}

/** The part of a picture that isn't see-through. Null when there is none. */
export function visibleBounds({
	rgba,
	width,
}: {
	rgba: Uint8ClampedArray;
	width: number;
}): { left: number; top: number; width: number; height: number } | null {
	let left = width;
	let right = -1;
	let top = 0;
	let bottom = -1;
	for (let at = 3, pixel = 0; at < rgba.length; at += 4, pixel++) {
		// Barely visible edges, such as the far end of a shadow, don't count.
		if (rgba[at] < 8) continue;
		const x = pixel % width;
		const y = Math.floor(pixel / width);
		if (bottom < 0) top = y;
		bottom = y;
		if (x < left) left = x;
		if (x > right) right = x;
	}
	return bottom < 0
		? null
		: { left, top, width: right - left + 1, height: bottom - top + 1 };
}
