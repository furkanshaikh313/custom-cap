import { describe, expect, test } from "bun:test";
import { GifEncoder, gifDelay } from "../gif/encoder";
import { compressIndices } from "../gif/lzw";
import { indexPixels } from "../gif/palette";

/** A plain GIF reader, written from the format's rules, to check the writer. */
function decodeGif(bytes: Uint8Array) {
	const u16 = (at: number) => bytes[at] | (bytes[at + 1] << 8);
	expect(String.fromCharCode(...bytes.slice(0, 6))).toBe("GIF89a");
	const width = u16(6);
	const height = u16(8);
	let at = 13;
	let loops = false;
	let control = { disposal: 0, transparent: -1, delay: 0 };
	let canvas = new Uint8Array(width * height * 4);
	const frames: { rgba: Uint8Array; delay: number; area: number[] }[] = [];
	const skipBlocks = () => {
		while (bytes[at] !== 0) at += bytes[at] + 1;
		at++;
	};
	while (bytes[at] !== 0x3b) {
		if (bytes[at] === 0x21) {
			const kind = bytes[at + 1];
			if (kind === 0xf9) {
				const flags = bytes[at + 3];
				control = {
					disposal: (flags >> 2) & 7,
					transparent: flags & 1 ? bytes[at + 6] : -1,
					delay: u16(at + 4),
				};
			} else if (kind === 0xff) loops = true;
			at += 2;
			skipBlocks();
			continue;
		}
		expect(bytes[at]).toBe(0x2c);
		const area = [u16(at + 1), u16(at + 3), u16(at + 5), u16(at + 7)];
		const tableSize = 2 << (bytes[at + 9] & 7);
		const table = bytes.slice(at + 10, at + 10 + tableSize * 3);
		at += 10 + tableSize * 3;
		const start = at;
		at++;
		skipBlocks();
		const indices = decompress(bytes.slice(start, at));
		expect(indices.length).toBe(area[2] * area[3]);
		const before = canvas.slice();
		indices.forEach((index, i) => {
			if (index === control.transparent) return;
			expect(index).toBeLessThan(tableSize);
			const x = area[0] + (i % area[2]);
			const y = area[1] + Math.floor(i / area[2]);
			canvas.set(
				[...table.slice(index * 3, index * 3 + 3), 255],
				(y * width + x) * 4,
			);
		});
		frames.push({ rgba: canvas.slice(), delay: control.delay, area });
		if (control.disposal === 2) {
			canvas = before;
			for (let y = area[1]; y < area[1] + area[3]; y++) {
				canvas.fill(
					0,
					(y * width + area[0]) * 4,
					(y * width + area[0] + area[2]) * 4,
				);
			}
		}
	}
	expect(at).toBe(bytes.length - 1);
	return { width, height, loops, frames };
}

function decompress(blocks: Uint8Array): number[] {
	const min = blocks[0];
	const data: number[] = [];
	for (let at = 1; blocks[at] !== 0; at += blocks[at] + 1) {
		data.push(...blocks.slice(at + 1, at + 1 + blocks[at]));
	}
	const clear = 1 << min;
	let bit = 0;
	const read = (size: number) => {
		let value = 0;
		for (let i = 0; i < size; i++, bit++) {
			value |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
		}
		return value;
	};
	let table: number[][] = [];
	let size = min + 1;
	let previous: number[] | null = null;
	const out: number[] = [];
	for (;;) {
		const code = read(size);
		if (code === clear) {
			table = Array.from({ length: clear + 2 }, (_, i) => [i]);
			size = min + 1;
			previous = null;
			continue;
		}
		if (code === clear + 1) return out;
		const run: number[] | undefined =
			table[code] ?? (previous ? [...previous, previous[0]] : undefined);
		if (!run || code > table.length) throw new Error("Bad code");
		for (const index of run) out.push(index);
		if (previous && table.length < 4096) {
			table.push([...previous, run[0]]);
			if (table.length === 1 << size && size < 12) size++;
		}
		previous = run;
	}
}

function noise(length: number, colors: number) {
	let seed = 7;
	return Uint8Array.from({ length }, () => {
		seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
		return (seed >> 8) % colors;
	});
}

const read = async (blob: Blob) =>
	decodeGif(new Uint8Array(await blob.arrayBuffer()));

function picture(
	width: number,
	height: number,
	paint: (x: number, y: number) => number[],
) {
	const rgba = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const [r, g, b, a = 255] = paint(x, y);
			rgba.set([r, g, b, a], (y * width + x) * 4);
		}
	}
	return rgba;
}

describe("compressIndices", () => {
	test("comes back the same at every length, so code widths line up at the end", () => {
		for (const bits of [1, 2, 4, 8]) {
			const all = noise(700, 1 << bits);
			for (let length = 1; length <= all.length; length++) {
				const indices = all.slice(0, length);
				const packed = compressIndices({ indices, bitsPerPixel: bits });
				expect(decompress(packed)).toEqual([...indices]);
			}
		}
	});

	test("survives filling up its table, and long flat runs", () => {
		for (const indices of [noise(60_000, 256), new Uint8Array(60_000)]) {
			const packed = compressIndices({ indices, bitsPerPixel: 8 });
			expect(decompress(packed)).toEqual([...indices]);
		}
	});
});

describe("indexPixels", () => {
	test("keeps the exact colours when there are few", () => {
		const rgba = picture(16, 16, (x, y) => [x * 16 + 3, y * 16 + 1, 77]);
		const { palette, indices } = indexPixels({
			rgba,
			width: 16,
			skip: new Uint8Array(256),
			maxColors: 256,
		});
		for (let i = 0; i < 256; i++) {
			const at = indices[i] * 3;
			expect([...palette.slice(at, at + 3)]).toEqual([
				...rgba.slice(i * 4, i * 4 + 3),
			]);
		}
	});

	test("stays close in a picture with thousands of colours", () => {
		const rgba = picture(128, 128, (x, y) => [x * 2, y * 2, 255 - x - y / 2]);
		const { palette, indices } = indexPixels({
			rgba,
			width: 128,
			skip: new Uint8Array(128 * 128),
			maxColors: 256,
		});
		expect(palette.length).toBeLessThanOrEqual(256 * 3);
		let off = 0;
		indices.forEach((index, i) => {
			for (let c = 0; c < 3; c++) {
				off += Math.abs(palette[index * 3 + c] - rgba[i * 4 + c]);
			}
		});
		expect(off / indices.length / 3).toBeLessThan(8);
	});
});

describe("GifEncoder", () => {
	test("draws only what changed, and joins frames that are the same", async () => {
		const gif = new GifEncoder({ width: 20, height: 10 });
		const at = (left: number) =>
			picture(20, 10, (x, y) =>
				x >= left && x < left + 3 && y > 3 && y < 6 ? [255, 0, 0] : [9, 9, 9],
			);
		for (const left of [2, 2, 4, 4, 4]) {
			gif.addFrame({ rgba: at(left), delay: 10 });
		}
		const { frames, loops, width, height } = await read(gif.finish());
		expect({ width, height, loops }).toEqual({
			width: 20,
			height: 10,
			loops: true,
		});
		expect(frames.map(({ delay }) => delay)).toEqual([20, 30]);
		expect(frames[1].area).toEqual([2, 4, 5, 2]);
		expect([...frames[1].rgba]).toEqual([...at(4)]);
	});

	test("wipes see-through frames, so nothing trails behind", async () => {
		const gif = new GifEncoder({
			width: 8,
			height: 4,
			transparent: true,
			loop: false,
		});
		const at = (left: number) =>
			picture(8, 4, (x) => (x === left ? [0, 200, 0] : [0, 0, 0, 0]));
		gif.addFrame({ rgba: at(1), delay: 5 });
		gif.addFrame({ rgba: at(6), delay: 5 });
		gif.addFrame({ rgba: at(-1), delay: 5 });
		const { frames, loops } = await read(gif.finish());
		expect(loops).toBe(false);
		expect([...frames[1].rgba]).toEqual([...at(6)]);
		expect(frames[2].rgba.every((value) => value === 0)).toBe(true);
	});

	test("keeps its length at frame rates that don't divide evenly", () => {
		for (const fps of [10, 15, 24, 29.97, 30, 50]) {
			let total = 0;
			const frames = Math.round(fps * 60);
			for (let frame = 0; frame < frames; frame++) {
				total += gifDelay({ frame, fps });
			}
			expect(Math.abs(total - (frames * 100) / fps)).toBeLessThanOrEqual(1);
		}
	});
});
