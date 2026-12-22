import { describe, expect, test } from "bun:test";
import {
	applyAlpha,
	frameFileName,
	scaleToShortSide,
	smallerSides,
	visibleBounds,
} from "../image";

describe("export sizes", () => {
	test("offers smaller sizes only, and keeps the shape", () => {
		const portrait = { width: 1080, height: 1920 };
		expect(smallerSides(portrait)).toEqual([720, 480, 320, 240]);
		expect(scaleToShortSide({ ...portrait, shortSide: 480 })).toEqual({
			width: 480,
			height: 853,
		});
		expect(scaleToShortSide({ ...portrait, shortSide: 2000 })).toEqual(portrait);
		expect(scaleToShortSide(portrait)).toEqual(portrait);
	});
});

test("applyAlpha gives half-clear pixels their full colour back", () => {
	const color = new Uint8ClampedArray([
		128, 64, 0, 255, 10, 20, 30, 255, 0, 0, 0, 255,
	]);
	applyAlpha({
		color,
		alpha: new Uint8ClampedArray([
			128, 128, 128, 255, 255, 255, 255, 255, 0, 0, 0, 255,
		]),
	});
	expect([...color]).toEqual([255, 128, 0, 128, 10, 20, 30, 255, 0, 0, 0, 0]);
});

test("frame files sort in order", () => {
	const names = [0, 9, 99, 12344].map((index) =>
		frameFileName({ index, count: 200_000 }),
	);
	expect([...names].sort()).toEqual(names);
	expect(frameFileName({ index: 0, count: 10 })).toBe("frame-00001.png");
});

test("visibleBounds finds what there is to see", () => {
	const rgba = new Uint8ClampedArray(5 * 4 * 4);
	expect(visibleBounds({ rgba, width: 5 })).toBeNull();
	for (const [x, y] of [[1, 1], [3, 2]]) rgba[(y * 5 + x) * 4 + 3] = 255;
	expect(visibleBounds({ rgba, width: 5 })).toEqual({
		left: 1,
		top: 1,
		width: 3,
		height: 2,
	});
});
