/**
 * Picks the colours of one GIF frame. A frame with few enough colours keeps
 * them exactly. Anything else gets the palette that loses the least, with a
 * fine fixed pattern to hide the steps in smooth areas.
 */

export interface IndexedPixels {
	/** r, g, b for each colour in use. */
	palette: Uint8Array;
	/** One palette entry per pixel. Skipped pixels are 0. */
	indices: Uint8Array;
}

const CELLS = 1 << 15;
/** How far the pattern moves a colour, out of 255. */
const DITHER_STRENGTH = 12;

// Ordered rather than error diffusion: the pattern stays put from frame to
// frame, so still areas don't shimmer.
const BAYER = [
	0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
	14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
	51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23,
	61, 29, 53, 21,
].map((value) => ((value + 0.5) / 64 - 0.5) * DITHER_STRENGTH);

const cellOf = (r: number, g: number, b: number) =>
	((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

const clampByte = (value: number) =>
	value < 0 ? 0 : value > 255 ? 255 : Math.round(value);

export function indexPixels({
	rgba,
	width,
	skip,
	maxColors,
}: {
	rgba: Uint8ClampedArray | Uint8Array;
	width: number;
	/** 1 for pixels that won't be drawn. */
	skip: Uint8Array;
	maxColors: number;
}): IndexedPixels {
	return (
		indexExactly({ rgba, skip, maxColors }) ??
		indexClosest({ rgba, width, skip, maxColors })
	);
}

function indexExactly({
	rgba,
	skip,
	maxColors,
}: {
	rgba: Uint8ClampedArray | Uint8Array;
	skip: Uint8Array;
	maxColors: number;
}): IndexedPixels | null {
	const known = new Map<number, number>();
	const indices = new Uint8Array(skip.length);
	let lastColor = -1;
	let lastIndex = 0;
	for (let pixel = 0, at = 0; pixel < skip.length; pixel++, at += 4) {
		if (skip[pixel]) continue;
		const color = (rgba[at] << 16) | (rgba[at + 1] << 8) | rgba[at + 2];
		if (color !== lastColor) {
			let index = known.get(color);
			if (index === undefined) {
				if (known.size === maxColors) return null;
				index = known.size;
				known.set(color, index);
			}
			lastColor = color;
			lastIndex = index;
		}
		indices[pixel] = lastIndex;
	}
	const palette = new Uint8Array(known.size * 3);
	for (const [color, index] of known) {
		palette[index * 3] = color >> 16;
		palette[index * 3 + 1] = (color >> 8) & 0xff;
		palette[index * 3 + 2] = color & 0xff;
	}
	return { palette, indices };
}

function indexClosest({
	rgba,
	width,
	skip,
	maxColors,
}: {
	rgba: Uint8ClampedArray | Uint8Array;
	width: number;
	skip: Uint8Array;
	maxColors: number;
}): IndexedPixels {
	const palette = buildPalette({ rgba, skip, maxColors });
	const indices = new Uint8Array(skip.length);
	const nearest = new Int16Array(CELLS).fill(-1);
	for (let pixel = 0, at = 0; pixel < skip.length; pixel++, at += 4) {
		if (skip[pixel]) continue;
		const x = pixel % width;
		const y = (pixel / width) | 0;
		const shift = BAYER[((y & 7) << 3) | (x & 7)];
		const r = clampByte(rgba[at] + shift);
		const g = clampByte(rgba[at + 1] + shift);
		const b = clampByte(rgba[at + 2] + shift);
		const cell = cellOf(r, g, b);
		if (nearest[cell] < 0) {
			nearest[cell] = findNearest({ palette, r, g, b });
		}
		indices[pixel] = nearest[cell];
	}
	return { palette, indices };
}

function findNearest({
	palette,
	r,
	g,
	b,
}: {
	palette: Uint8Array;
	r: number;
	g: number;
	b: number;
}): number {
	let best = 0;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (let i = 0; i < palette.length; i += 3) {
		const dr = palette[i] - r;
		const dg = palette[i + 1] - g;
		const db = palette[i + 2] - b;
		const distance = dr * dr * 2 + dg * dg * 4 + db * db;
		if (distance < bestDistance) {
			bestDistance = distance;
			best = i / 3;
		}
	}
	return best;
}

interface Box {
	start: number;
	end: number;
	mean: [number, number, number];
	/** The channel that varies most, and how much is lost by using one colour. */
	axis: number;
	loss: number;
}

function buildPalette({
	rgba,
	skip,
	maxColors,
}: {
	rgba: Uint8ClampedArray | Uint8Array;
	skip: Uint8Array;
	maxColors: number;
}): Uint8Array {
	const counts = new Float64Array(CELLS);
	const sums = [
		new Float64Array(CELLS),
		new Float64Array(CELLS),
		new Float64Array(CELLS),
	];
	for (let pixel = 0, at = 0; pixel < skip.length; pixel++, at += 4) {
		if (skip[pixel]) continue;
		const cell = cellOf(rgba[at], rgba[at + 1], rgba[at + 2]);
		counts[cell]++;
		sums[0][cell] += rgba[at];
		sums[1][cell] += rgba[at + 1];
		sums[2][cell] += rgba[at + 2];
	}
	const cells: number[] = [];
	for (let cell = 0; cell < CELLS; cell++) if (counts[cell]) cells.push(cell);

	const measure = (start: number, end: number): Box => {
		let count = 0;
		const total = [0, 0, 0];
		const squares = [0, 0, 0];
		for (let i = start; i < end; i++) {
			const cell = cells[i];
			const n = counts[cell];
			count += n;
			for (let c = 0; c < 3; c++) {
				const sum = sums[c][cell];
				total[c] += sum;
				squares[c] += (sum * sum) / n;
			}
		}
		const mean = total.map((sum) => sum / count) as Box["mean"];
		const losses = squares.map((square, c) => square - total[c] * mean[c]);
		const axis = losses.indexOf(Math.max(...losses));
		return {
			start,
			end,
			mean,
			axis,
			loss: end - start > 1 ? losses[0] + losses[1] + losses[2] : 0,
		};
	};

	const boxes = [measure(0, cells.length)];
	while (boxes.length < maxColors) {
		let worst = 0;
		for (let i = 1; i < boxes.length; i++) {
			if (boxes[i].loss > boxes[worst].loss) worst = i;
		}
		const box = boxes[worst];
		if (box.loss <= 1e-6) break;
		const channel = sums[box.axis];
		const middle = box.mean[box.axis];
		let split = box.start;
		for (let i = box.start; i < box.end; i++) {
			const cell = cells[i];
			if (channel[cell] / counts[cell] <= middle) {
				cells[i] = cells[split];
				cells[split++] = cell;
			}
		}
		if (split === box.start || split === box.end) {
			// Rounding put everything on one side. Nothing to gain here.
			box.loss = 0;
			continue;
		}
		boxes[worst] = measure(box.start, split);
		boxes.push(measure(split, box.end));
	}

	return new Uint8Array(
		boxes.flatMap((box) => box.mean.map((value) => Math.round(value))),
	);
}
