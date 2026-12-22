import { compressIndices } from "./lzw";
import { indexPixels } from "./palette";

const MAX_SIDE = 0xffff;
const MAX_DELAY = 0xffff;
/** Below this many hundredths, browsers slow a GIF down to 10 frames a second. */
const MIN_DELAY = 2;
const SOLID_FROM = 128;

const KEEP = 1;
const CLEAR = 2;

interface Frame {
	left: number;
	top: number;
	width: number;
	height: number;
	palette: Uint8Array;
	/** Table entries, a power of two. */
	tableBits: number;
	transparentIndex: number | null;
	data: Uint8Array;
	/** Hundredths of a second. */
	delay: number;
}

/**
 * GIF counts time in hundredths of a second. Rounding where each frame starts,
 * rather than its length, keeps long GIFs from drifting.
 */
export function gifDelay({
	frame,
	fps,
}: {
	frame: number;
	fps: number;
}): number {
	const start = Math.round((frame * 100) / fps);
	return Math.max(MIN_DELAY, Math.round(((frame + 1) * 100) / fps) - start);
}

/** Writes an animated GIF. Frames are full-size RGBA pictures. */
export class GifEncoder {
	private readonly width: number;
	private readonly height: number;
	private readonly transparent: boolean;
	private readonly parts: BlobPart[] = [];
	private previous: Uint32Array | null = null;
	/** Held back until the next one, in case that is the same picture. */
	private pending: Frame | null = null;

	constructor({
		width,
		height,
		transparent = false,
		loop = true,
	}: {
		width: number;
		height: number;
		transparent?: boolean;
		loop?: boolean;
	}) {
		if (width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE) {
			throw new Error("This size doesn't fit in a GIF");
		}
		this.width = width;
		this.height = height;
		this.transparent = transparent;
		this.parts.push(
			bytes("GIF89a"),
			// No shared colours: each frame brings its own.
			new Uint8Array([...short(width), ...short(height), 0, 0, 0]),
		);
		if (loop) {
			this.parts.push(
				new Uint8Array([0x21, 0xff, 11]),
				bytes("NETSCAPE2.0"),
				new Uint8Array([3, 1, 0, 0, 0]),
			);
		}
	}

	addFrame({
		rgba,
		delay,
	}: {
		rgba: Uint8ClampedArray;
		delay: number;
	}): void {
		if (rgba.length !== this.width * this.height * 4) {
			throw new Error("The frame has the wrong size");
		}
		const pixels = new Uint32Array(rgba.slice().buffer);
		const area = this.changedArea(pixels);
		if (!area && this.pending && this.pending.delay + delay <= MAX_DELAY) {
			this.pending.delay += delay;
			return;
		}
		this.writePending();
		this.pending = this.buildFrame({
			rgba,
			pixels,
			area: area ?? { left: 0, top: 0, width: 1, height: 1 },
			delay,
		});
		this.previous = pixels;
	}

	finish(): Blob {
		this.writePending();
		return new Blob([...this.parts, new Uint8Array([0x3b])], {
			type: "image/gif",
		});
	}

	/** Null when nothing changed. */
	private changedArea(pixels: Uint32Array) {
		const { previous, width, height } = this;
		const whole = { left: 0, top: 0, width, height };
		if (!previous) return whole;
		let left = width;
		let right = -1;
		let top = height;
		let bottom = -1;
		for (let y = 0, at = 0; y < height; y++) {
			for (let x = 0; x < width; x++, at++) {
				if (pixels[at] === previous[at]) continue;
				if (x < left) left = x;
				if (x > right) right = x;
				if (y < top) top = y;
				bottom = y;
			}
		}
		if (right < 0) return null;
		// See-through frames are wiped before the next one, so they need all of it.
		if (this.transparent) return whole;
		return { left, top, width: right - left + 1, height: bottom - top + 1 };
	}

	private buildFrame({
		rgba,
		pixels,
		area,
		delay,
	}: {
		rgba: Uint8ClampedArray;
		pixels: Uint32Array;
		area: { left: number; top: number; width: number; height: number };
		delay: number;
	}): Frame {
		const size = area.width * area.height;
		const cropped = new Uint8ClampedArray(size * 4);
		const skip = new Uint8Array(size);
		let skipped = 0;
		for (let y = 0, to = 0; y < area.height; y++) {
			const row = (area.top + y) * this.width + area.left;
			cropped.set(
				rgba.subarray(row * 4, (row + area.width) * 4),
				y * area.width * 4,
			);
			for (let x = 0; x < area.width; x++, to++) {
				const isSkipped = this.transparent
					? rgba[(row + x) * 4 + 3] < SOLID_FROM
					: this.previous?.[row + x] === pixels[row + x];
				if (isSkipped) {
					skip[to] = 1;
					skipped++;
				}
			}
		}

		const { palette, indices } = indexPixels({
			rgba: cropped,
			width: area.width,
			skip,
			maxColors: skipped > 0 ? 255 : 256,
		});
		const colors = palette.length / 3;
		const transparentIndex = skipped > 0 ? colors : null;
		if (transparentIndex !== null) {
			for (let i = 0; i < size; i++) {
				if (skip[i]) indices[i] = transparentIndex;
			}
		}
		const entries = colors + (transparentIndex === null ? 0 : 1);
		const tableBits = Math.max(1, Math.ceil(Math.log2(entries)));
		return {
			...area,
			palette,
			tableBits,
			transparentIndex,
			data: compressIndices({ indices, bitsPerPixel: tableBits }),
			delay,
		};
	}

	private writePending(): void {
		const frame = this.pending;
		if (!frame) return;
		this.pending = null;
		const table = new Uint8Array(3 << frame.tableBits);
		table.set(frame.palette);
		const disposal = this.transparent ? CLEAR : KEEP;
		this.parts.push(
			new Uint8Array([
				0x21,
				0xf9,
				4,
				(disposal << 2) | (frame.transparentIndex === null ? 0 : 1),
				...short(frame.delay),
				frame.transparentIndex ?? 0,
				0,
				0x2c,
				...short(frame.left),
				...short(frame.top),
				...short(frame.width),
				...short(frame.height),
				0x80 | (frame.tableBits - 1),
			]),
			table,
			frame.data as BlobPart,
		);
	}
}

const short = (value: number) => [value & 0xff, value >> 8];

const bytes = (text: string) =>
	Uint8Array.from(text, (character) => character.charCodeAt(0));
