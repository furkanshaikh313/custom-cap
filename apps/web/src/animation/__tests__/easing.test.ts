import { describe, expect, test } from "bun:test";
import { SEGMENT_EASINGS, bakeEasing, easeProgress } from "../easing";

const samples = Array.from({ length: 201 }, (_, index) => index / 200);
const curve = (type: (typeof SEGMENT_EASINGS)[number]["type"], amount: number) =>
	samples.map((progress) => easeProgress({ easing: { type, amount }, progress }));

describe("segment easings", () => {
	test("all start at 0, end at 1 and stay finite across their range", () => {
		for (const { type, min, max } of SEGMENT_EASINGS) {
			for (const amount of [min, max]) {
				const values = curve(type, amount);
				expect(values[0]).toBe(0);
				expect(values[200]).toBe(1);
				expect(values.every(Number.isFinite)).toBe(true);
			}
		}
	});

	test("bounce hits the target the chosen number of times and never passes it", () => {
		const values = curve("bounce", 3);
		expect(Math.max(...values)).toBeLessThanOrEqual(1);
		let dips = 0;
		for (let i = 1; i < 200; i++) {
			if (values[i] < values[i - 1] && values[i] <= values[i + 1]) dips++;
		}
		expect(dips).toBe(3);
	});

	test("overshoot and elastic go past the target; more strength goes further", () => {
		expect(Math.max(...curve("elastic", 3))).toBeGreaterThan(1.05);
		expect(Math.max(...curve("overshoot", 1.7))).toBeCloseTo(1.1, 2);
		expect(Math.max(...curve("overshoot", 4))).toBeGreaterThan(
			Math.max(...curve("overshoot", 1.7)),
		);
	});

	test("steps hold flat values", () => {
		expect(new Set(curve("steps", 4)).size).toBe(5);
	});

	test("baked points lie on the ease", () => {
		const easing = { type: "bounce", amount: 3 } as const;
		const { points, isStepped } = bakeEasing({ easing });
		expect(isStepped).toBe(false);
		for (const { progress, value } of points) {
			expect(value).toBe(easeProgress({ easing, progress }));
		}
		expect(bakeEasing({ easing: { type: "steps", amount: 4 } }).points).toHaveLength(3);
	});
});
