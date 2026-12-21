import { describe, expect, test } from "bun:test";
import {
	collectKeyframeTimes,
	findAdjacentKeyframeTime,
	planKeyframeGroupToggle,
} from "@/animation/keyframe-navigation";

const keyframes = [
	{ propertyPath: "transform.positionX", time: 300 },
	{ propertyPath: "transform.positionY", time: 300 },
	{ propertyPath: "opacity", time: 100 },
	{ propertyPath: "transform.positionX", time: 900 },
];

describe("collectKeyframeTimes", () => {
	test("sorts and de-duplicates times across paths", () => {
		expect(collectKeyframeTimes({ keyframes })).toEqual([100, 300, 900]);
	});

	test("limits to the requested paths", () => {
		expect(
			collectKeyframeTimes({ keyframes, paths: ["transform.positionX"] }),
		).toEqual([300, 900]);
	});
});

describe("findAdjacentKeyframeTime", () => {
	const times = [100, 300, 900];

	test("finds the next and previous keyframe", () => {
		expect(findAdjacentKeyframeTime({ times, current: 200, direction: "next" })).toBe(300);
		expect(findAdjacentKeyframeTime({ times, current: 200, direction: "previous" })).toBe(100);
	});

	test("moves past a keyframe the playhead is parked on", () => {
		expect(findAdjacentKeyframeTime({ times, current: 300, direction: "next", tolerance: 1 })).toBe(900);
		expect(findAdjacentKeyframeTime({ times, current: 300, direction: "previous", tolerance: 1 })).toBe(100);
	});

	test("returns null at either end", () => {
		expect(findAdjacentKeyframeTime({ times, current: 900, direction: "next" })).toBeNull();
		expect(findAdjacentKeyframeTime({ times, current: 50, direction: "previous" })).toBeNull();
	});
});

describe("planKeyframeGroupToggle", () => {
	test("keys every property when none is keyed at the playhead", () => {
		const plan = planKeyframeGroupToggle({
			entries: [
				{ propertyPath: "a", value: 1, keyframeIdAtTime: null },
				{ propertyPath: "b", value: 2, keyframeIdAtTime: null },
			],
		});
		expect(plan.kind).toBe("add");
		expect(plan.kind === "add" && plan.entries.length).toBe(2);
	});

	test("fills in the missing keys when some are keyed (CapCut)", () => {
		const plan = planKeyframeGroupToggle({
			entries: [
				{ propertyPath: "a", value: 1, keyframeIdAtTime: "k1" },
				{ propertyPath: "b", value: 2, keyframeIdAtTime: null },
			],
		});
		expect(plan).toEqual({
			kind: "add",
			entries: [{ propertyPath: "b", value: 2, keyframeIdAtTime: null }],
		});
	});

	test("removes all keyframes when every property is keyed", () => {
		const plan = planKeyframeGroupToggle({
			entries: [
				{ propertyPath: "a", value: 1, keyframeIdAtTime: "k1" },
				{ propertyPath: "b", value: 2, keyframeIdAtTime: "k2" },
			],
		});
		expect(plan.kind).toBe("remove");
		expect(plan.kind === "remove" && plan.entries.length).toBe(2);
	});

	test("does nothing without properties", () => {
		expect(planKeyframeGroupToggle({ entries: [] }).kind).toBe("none");
	});
});
