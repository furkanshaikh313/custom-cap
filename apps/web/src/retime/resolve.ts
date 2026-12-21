import type { RetimeConfig } from "@/timeline";
import { clampRetimeRate } from "@/retime/rate";
import {
	curveClipToSource,
	curveRateAtClipTime,
	curveSourceToClip,
	getCurveDurationForSourceSpan,
	scaleCurveTime,
} from "@/retime/curve";

function getSafeRate({ rate }: { rate: number }): number {
	return clampRetimeRate({ rate });
}

export function hasSpeedCurve(retime?: RetimeConfig): boolean {
	return !!retime?.curve && retime.curve.sourceSpan > 0;
}

/**
 * Curves are stored in ticks. Code that works in seconds (audio mixing and
 * waveforms) converts the retime once with this before mapping times.
 */
export function retimeInSeconds({
	retime,
	ticksPerSecond,
}: {
	retime?: RetimeConfig;
	ticksPerSecond: number;
}): RetimeConfig | undefined {
	if (!retime?.curve) return retime;
	return { ...retime, curve: scaleCurveTime(retime.curve, 1 / ticksPerSecond) };
}

export function getSourceTimeAtClipTime({
	clipTime,
	retime,
}: {
	clipTime: number;
	retime?: RetimeConfig;
}): number {
	if (retime?.curve && hasSpeedCurve(retime)) {
		return curveClipToSource(retime.curve, clipTime);
	}
	return clipTime * getSafeRate({ rate: retime?.rate ?? 1 });
}

export function getClipTimeAtSourceTime({
	sourceTime,
	retime,
}: {
	sourceTime: number;
	retime?: RetimeConfig;
}): number {
	if (retime?.curve && hasSpeedCurve(retime)) {
		return curveSourceToClip(retime.curve, sourceTime);
	}
	return sourceTime / getSafeRate({ rate: retime?.rate ?? 1 });
}

export function getEffectiveRateAt({
	clipTime = 0,
	retime,
}: {
	clipTime?: number;
	retime?: RetimeConfig;
}): number {
	if (retime?.curve && hasSpeedCurve(retime)) {
		return curveRateAtClipTime(retime.curve, clipTime);
	}
	return getSafeRate({ rate: retime?.rate ?? 1 });
}

export function getTimelineDurationForSourceSpan({
	sourceSpan,
	retime,
}: {
	sourceSpan: number;
	retime?: RetimeConfig;
}): number {
	if (sourceSpan <= 0) {
		return 0;
	}
	if (retime?.curve) {
		return getCurveDurationForSourceSpan(retime.curve, sourceSpan);
	}
	return sourceSpan / getSafeRate({ rate: retime?.rate ?? 1 });
}
