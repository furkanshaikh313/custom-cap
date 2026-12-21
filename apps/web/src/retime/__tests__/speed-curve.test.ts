import { describe, expect, test } from "bun:test";
import {
	SPEED_CURVE_PRESETS,
	cropCurve,
	curveClipToSource,
	curveRateAtClipTime,
	curveSourceToClip,
	evaluateCurveRate,
	getCurveAverageRate,
	getCurveDurationForSourceSpan,
	normalizeCurvePoints,
	type SpeedCurve,
} from "@/retime/curve";
import {
	getClipTimeAtSourceTime,
	getSourceTimeAtClipTime,
	getTimelineDurationForSourceSpan,
	retimeInSeconds,
} from "@/retime/resolve";
import { splitRetimeAtClipTime } from "@/retime/split";

const S = 120_000;
const flat = (rate: number, seconds = 10): SpeedCurve => ({
	points: [{ x: 0, rate }, { x: 1, rate }],
	sourceSpan: seconds * S,
});

describe("speed curve evaluation", () => {
	test("passes through its points and never overshoots them", () => {
		const points = [{ x: 0, rate: 1 }, { x: 0.5, rate: 4 }, { x: 1, rate: 1 }];
		expect(evaluateCurveRate(points, 0.5)).toBeCloseTo(4, 6);
		expect(evaluateCurveRate(points, 0)).toBeCloseTo(1, 6);
		for (let i = 0; i <= 100; i++) {
			const rate = evaluateCurveRate(points, i / 100);
			expect(rate).toBeGreaterThanOrEqual(1 - 1e-9);
			expect(rate).toBeLessThanOrEqual(4 + 1e-9);
		}
	});

	test("normalises points to start at 0 and end at 1", () => {
		const points = normalizeCurvePoints([{ x: 0.4, rate: 2 }, { x: 0.2, rate: 50 }]);
		expect(points[0]).toEqual({ x: 0, rate: 10 });
		expect(points[points.length - 1]).toEqual({ x: 1, rate: 2 });
	});
});

describe("time mapping", () => {
	test("a flat 2x curve matches constant 2x speed", () => {
		const curve = flat(2);
		expect(getCurveDurationForSourceSpan(curve, curve.sourceSpan)).toBeCloseTo(5 * S, 0);
		expect(curveClipToSource(curve, 2 * S)).toBeCloseTo(4 * S, 0);
		expect(curveSourceToClip(curve, 4 * S)).toBeCloseTo(2 * S, 0);
		expect(getCurveAverageRate(curve.points)).toBeCloseTo(2, 6);
	});

	test("clip -> source -> clip round-trips for every preset", () => {
		for (const preset of SPEED_CURVE_PRESETS) {
			const curve = { points: preset.points, sourceSpan: 8 * S };
			const duration = getCurveDurationForSourceSpan(curve, curve.sourceSpan);
			expect(curveClipToSource(curve, 0)).toBeCloseTo(0, 3);
			expect(curveClipToSource(curve, duration)).toBeCloseTo(curve.sourceSpan, 0);
			for (let i = 0; i <= 20; i++) {
				const clipTime = (duration * i) / 20;
				const source = curveClipToSource(curve, clipTime);
				expect(Math.abs(curveSourceToClip(curve, source) - clipTime)).toBeLessThan(5);
			}
		}
	});

	test("source time only moves forward", () => {
		const curve = { points: SPEED_CURVE_PRESETS[0].points, sourceSpan: 6 * S };
		const duration = getCurveDurationForSourceSpan(curve, curve.sourceSpan);
		let previous = -1;
		for (let i = 0; i <= 200; i++) {
			const source = curveClipToSource(curve, (duration * i) / 200);
			expect(source).toBeGreaterThan(previous);
			previous = source;
		}
	});

	test("speed at a clip time follows the curve", () => {
		const curve: SpeedCurve = { points: [{ x: 0, rate: 0.5 }, { x: 1, rate: 3 }], sourceSpan: 4 * S };
		const duration = getCurveDurationForSourceSpan(curve, curve.sourceSpan);
		expect(curveRateAtClipTime(curve, 0)).toBeCloseTo(0.5, 2);
		expect(curveRateAtClipTime(curve, duration)).toBeCloseTo(3, 2);
	});

	test("resolve helpers use the curve and keep constant speed unchanged", () => {
		const retime = { rate: 2, curve: flat(2) };
		expect(getSourceTimeAtClipTime({ clipTime: S, retime })).toBeCloseTo(2 * S, 0);
		expect(getClipTimeAtSourceTime({ sourceTime: 2 * S, retime })).toBeCloseTo(S, 0);
		expect(getTimelineDurationForSourceSpan({ sourceSpan: 10 * S, retime })).toBeCloseTo(5 * S, 0);
		expect(getSourceTimeAtClipTime({ clipTime: S, retime: { rate: 3 } })).toBe(3 * S);
	});

	test("seconds conversion gives the same mapping in seconds", () => {
		const retime = { rate: 1, curve: { points: SPEED_CURVE_PRESETS[1].points, sourceSpan: 5 * S } };
		const seconds = retimeInSeconds({ retime, ticksPerSecond: S });
		const ticks = getSourceTimeAtClipTime({ clipTime: 1.5 * S, retime });
		const secs = getSourceTimeAtClipTime({ clipTime: 1.5, retime: seconds });
		expect(secs * S).toBeCloseTo(ticks, 0);
	});
});

describe("splitting", () => {
	test("both halves keep their part of the curve and add up to the whole", () => {
		const curve: SpeedCurve = { points: [{ x: 0, rate: 0.5 }, { x: 1, rate: 4 }], sourceSpan: 10 * S };
		const retime = { rate: getCurveAverageRate(curve.points), curve };
		const duration = getCurveDurationForSourceSpan(curve, curve.sourceSpan);
		const splitClipTime = duration / 2;
		const { left, right } = splitRetimeAtClipTime({ retime, splitClipTime });
		const leftDuration = getTimelineDurationForSourceSpan({ sourceSpan: left!.curve!.sourceSpan, retime: left });
		const rightDuration = getTimelineDurationForSourceSpan({ sourceSpan: right!.curve!.sourceSpan, retime: right });
		expect(left!.curve!.sourceSpan + right!.curve!.sourceSpan).toBeCloseTo(curve.sourceSpan, 0);
		expect(Math.abs(leftDuration - splitClipTime)).toBeLessThan(S * 0.01);
		expect(Math.abs(leftDuration + rightDuration - duration)).toBeLessThan(S * 0.01);
		expect(evaluateCurveRate(left!.curve!.points, 0)).toBeCloseTo(0.5, 2);
		expect(evaluateCurveRate(right!.curve!.points, 1)).toBeCloseTo(4, 2);
	});

	test("cropping a flat curve keeps its speed", () => {
		const cropped = cropCurve(flat(3), 0.25, 0.75);
		expect(cropped.sourceSpan).toBeCloseTo(5 * S, 0);
		expect(evaluateCurveRate(cropped.points, 0.5)).toBeCloseTo(3, 6);
	});
});
