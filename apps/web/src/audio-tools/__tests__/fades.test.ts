import { describe, expect, test } from "bun:test";
import { fadeGainAt, resolveFades } from "@/audio-tools/fades";

describe("audio fades", () => {
	test("fade in and out ramp linearly", () => {
		const params = { fadeIn: 2, fadeOut: 1 };
		expect(fadeGainAt(params, 10, 0)).toBe(0);
		expect(fadeGainAt(params, 10, 1)).toBeCloseTo(0.5);
		expect(fadeGainAt(params, 10, 5)).toBe(1);
		expect(fadeGainAt(params, 10, 9.5)).toBeCloseTo(0.5);
		expect(fadeGainAt(params, 10, 10)).toBe(0);
	});

	test("fades longer than the clip are scaled to fit", () => {
		const { fadeIn, fadeOut } = resolveFades({ fadeIn: 6, fadeOut: 6 }, 4);
		expect(fadeIn).toBeCloseTo(2);
		expect(fadeOut).toBeCloseTo(2);
	});

	test("no fades or bad values leave the gain alone", () => {
		expect(fadeGainAt({}, 10, 0)).toBe(1);
		expect(fadeGainAt({ fadeIn: -3, fadeOut: "x" }, 10, 0)).toBe(1);
	});
});
