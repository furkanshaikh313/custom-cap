import type { RetimeConfig } from "@/timeline";
import { cropCurve, getCurveAverageRate } from "./curve";
import { getSourceTimeAtClipTime } from "./resolve";

export function getSourceSpanAtClipTime({
	clipTime,
	retime,
}: {
	clipTime: number;
	retime?: RetimeConfig;
}): number {
	return Math.max(0, getSourceTimeAtClipTime({ clipTime, retime }));
}

function withCroppedCurve({
	retime,
	from,
	to,
}: {
	retime: RetimeConfig;
	from: number;
	to: number;
}): RetimeConfig {
	if (!retime.curve) return retime;
	const curve = cropCurve(retime.curve, from, to);
	return { ...retime, curve, rate: getCurveAverageRate(curve.points) };
}

/**
 * Splits a retime at a clip time. Constant speeds are copied to both halves;
 * a speed curve is cut so each half keeps its own part of the curve.
 */
export function splitRetimeAtClipTime({
	retime,
	splitClipTime,
}: {
	retime?: RetimeConfig;
	splitClipTime: number;
}): {
	left: RetimeConfig | undefined;
	right: RetimeConfig | undefined;
} {
	if (!retime?.curve || retime.curve.sourceSpan <= 0) {
		return { left: retime, right: retime };
	}
	const position =
		getSourceSpanAtClipTime({ clipTime: splitClipTime, retime }) /
		retime.curve.sourceSpan;
	return {
		left: withCroppedCurve({ retime, from: 0, to: position }),
		right: withCroppedCurve({ retime, from: position, to: 1 }),
	};
}

/** Keeps a curve stretched over the clip's new visible source span after a trim. */
export function fitRetimeToSourceSpan({
	retime,
	sourceSpan,
}: {
	retime?: RetimeConfig;
	sourceSpan: number;
}): RetimeConfig | undefined {
	if (!retime?.curve) return retime;
	return { ...retime, curve: { ...retime.curve, sourceSpan } };
}

export function adjustRetimeForTrimChange({
	retime,
}: {
	retime?: RetimeConfig;
	clipTrimTime: number;
	side: "start" | "end";
}): RetimeConfig | undefined {
	return retime;
}

/** Visible source span of a clip (the footage between its trims). */
export function getVisibleSourceSpan({
	duration,
	trimStart,
	trimEnd,
	sourceDuration,
	retime,
}: {
	duration: number;
	trimStart: number;
	trimEnd: number;
	sourceDuration?: number;
	retime?: RetimeConfig;
}): number {
	if (typeof sourceDuration === "number") {
		return Math.max(0, sourceDuration - trimStart - trimEnd);
	}
	return getSourceSpanAtClipTime({ clipTime: duration, retime });
}
