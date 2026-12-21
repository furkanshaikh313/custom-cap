/**
 * Speed curves: a clip's playback speed as a smooth function of position in
 * its visible source footage. Pure maths, no editor or WASM imports.
 *
 * - `x` is the normalised source position (0 = first visible source frame,
 *   1 = last). Points are kept sorted and always include x = 0 and x = 1.
 * - `rate` is the speed multiplier at that position (0.1x - 10x).
 * - Between points the curve is a monotone cubic in log2(rate), so it is smooth
 *   and never overshoots the points.
 * - `sourceSpan` is the visible source length the curve covers, in the same
 *   time unit as the clip times passed to the mapping functions.
 */

export interface SpeedCurvePoint {
	x: number;
	rate: number;
}

export interface SpeedCurve {
	points: SpeedCurvePoint[];
	sourceSpan: number;
	/** Preset the curve came from, if it is unedited. */
	preset?: string;
}

export const MIN_CURVE_RATE = 0.1;
export const MAX_CURVE_RATE = 10;
const TABLE_SIZE = 1024;

export function clampCurveRate(rate: number): number {
	if (!Number.isFinite(rate) || rate <= 0) return 1;
	return Math.min(MAX_CURVE_RATE, Math.max(MIN_CURVE_RATE, rate));
}

/** Sorts, clamps and makes sure the curve starts at x = 0 and ends at x = 1. */
export function normalizeCurvePoints(points: SpeedCurvePoint[]): SpeedCurvePoint[] {
	const sorted = points
		.map((point) => ({
			x: Math.min(1, Math.max(0, point.x)),
			rate: clampCurveRate(point.rate),
		}))
		.sort((a, b) => a.x - b.x);
	if (sorted.length === 0) return [{ x: 0, rate: 1 }, { x: 1, rate: 1 }];
	if (sorted[0].x > 0) sorted.unshift({ x: 0, rate: sorted[0].rate });
	if (sorted[sorted.length - 1].x < 1) sorted.push({ x: 1, rate: sorted[sorted.length - 1].rate });
	// Drop points that share an x with their neighbour (keep the later one).
	return sorted.filter((point, index) => index === sorted.length - 1 || sorted[index + 1].x - point.x > 1e-6);
}

/** Fritsch-Carlson tangents for a monotone cubic through (xs, ys). */
function monotoneTangents(xs: number[], ys: number[]): number[] {
	const n = xs.length;
	const slopes: number[] = [];
	for (let i = 0; i < n - 1; i++) slopes.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
	const tangents = new Array<number>(n).fill(0);
	if (n < 2) return tangents;
	tangents[0] = slopes[0];
	tangents[n - 1] = slopes[n - 2];
	for (let i = 1; i < n - 1; i++) {
		tangents[i] = slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2;
	}
	for (let i = 0; i < n - 1; i++) {
		if (slopes[i] === 0) {
			tangents[i] = 0;
			tangents[i + 1] = 0;
			continue;
		}
		const a = tangents[i] / slopes[i];
		const b = tangents[i + 1] / slopes[i];
		const h = a * a + b * b;
		if (h > 9) {
			const t = 3 / Math.sqrt(h);
			tangents[i] = t * a * slopes[i];
			tangents[i + 1] = t * b * slopes[i];
		}
	}
	return tangents;
}

interface CurveModel {
	xs: number[];
	logs: number[];
	tangents: number[];
}

const modelCache = new WeakMap<SpeedCurvePoint[], CurveModel>();

function getModel(points: SpeedCurvePoint[]): CurveModel {
	const cached = modelCache.get(points);
	if (cached) return cached;
	const normalized = normalizeCurvePoints(points);
	const xs = normalized.map((point) => point.x);
	const logs = normalized.map((point) => Math.log2(point.rate));
	const model = { xs, logs, tangents: monotoneTangents(xs, logs) };
	modelCache.set(points, model);
	return model;
}

/** Speed at normalised source position `x` (clamped to [0, 1]). */
export function evaluateCurveRate(points: SpeedCurvePoint[], x: number): number {
	const { xs, logs, tangents } = getModel(points);
	const u = Math.min(1, Math.max(0, x));
	let i = 0;
	while (i < xs.length - 2 && u > xs[i + 1]) i++;
	const h = xs[i + 1] - xs[i];
	if (h <= 0) return 2 ** logs[i];
	const t = (u - xs[i]) / h;
	const t2 = t * t;
	const t3 = t2 * t;
	const value =
		(2 * t3 - 3 * t2 + 1) * logs[i] +
		(t3 - 2 * t2 + t) * h * tangents[i] +
		(-2 * t3 + 3 * t2) * logs[i + 1] +
		(t3 - t2) * h * tangents[i + 1];
	return clampCurveRate(2 ** value);
}

interface CurveTable {
	/** Normalised clip time at each of TABLE_SIZE + 1 evenly spaced source positions. */
	clipAt: Float64Array;
	/** Clip duration per unit of source span: mean of 1 / rate. */
	durationFactor: number;
}

const tableCache = new WeakMap<SpeedCurvePoint[], CurveTable>();

function getTable(points: SpeedCurvePoint[]): CurveTable {
	const cached = tableCache.get(points);
	if (cached) return cached;
	const cumulative = new Float64Array(TABLE_SIZE + 1);
	let previous = 1 / evaluateCurveRate(points, 0);
	for (let i = 1; i <= TABLE_SIZE; i++) {
		const current = 1 / evaluateCurveRate(points, i / TABLE_SIZE);
		cumulative[i] = cumulative[i - 1] + ((previous + current) / 2) * (1 / TABLE_SIZE);
		previous = current;
	}
	const durationFactor = cumulative[TABLE_SIZE];
	for (let i = 0; i <= TABLE_SIZE; i++) cumulative[i] /= durationFactor;
	const table = { clipAt: cumulative, durationFactor };
	tableCache.set(points, table);
	return table;
}

/** Clip length for a given source span: span x mean(1 / rate). */
export function getCurveDurationForSourceSpan(curve: SpeedCurve, sourceSpan: number): number {
	return sourceSpan * getTable(curve.points).durationFactor;
}

/** Average speed over the whole curve (source span / clip duration). */
export function getCurveAverageRate(points: SpeedCurvePoint[]): number {
	return 1 / getTable(points).durationFactor;
}

/** Source time (relative to the clip's first visible source frame) at a clip time. */
export function curveClipToSource(curve: SpeedCurve, clipTime: number): number {
	const { clipAt, durationFactor } = getTable(curve.points);
	const clipDuration = curve.sourceSpan * durationFactor;
	if (clipDuration <= 0) return 0;
	if (clipTime <= 0) return clipTime * evaluateCurveRate(curve.points, 0);
	if (clipTime >= clipDuration) {
		return curve.sourceSpan + (clipTime - clipDuration) * evaluateCurveRate(curve.points, 1);
	}
	const target = clipTime / clipDuration;
	let low = 0;
	let high = TABLE_SIZE;
	while (high - low > 1) {
		const mid = (low + high) >> 1;
		if (clipAt[mid] <= target) low = mid;
		else high = mid;
	}
	const span = clipAt[high] - clipAt[low];
	const fraction = span > 0 ? (target - clipAt[low]) / span : 0;
	return ((low + fraction) / TABLE_SIZE) * curve.sourceSpan;
}

/** Clip time at a source time (relative to the first visible source frame). */
export function curveSourceToClip(curve: SpeedCurve, sourceTime: number): number {
	const { clipAt, durationFactor } = getTable(curve.points);
	const clipDuration = curve.sourceSpan * durationFactor;
	if (curve.sourceSpan <= 0) return 0;
	if (sourceTime <= 0) return sourceTime / evaluateCurveRate(curve.points, 0);
	if (sourceTime >= curve.sourceSpan) {
		return clipDuration + (sourceTime - curve.sourceSpan) / evaluateCurveRate(curve.points, 1);
	}
	const position = (sourceTime / curve.sourceSpan) * TABLE_SIZE;
	const index = Math.min(TABLE_SIZE - 1, Math.floor(position));
	const fraction = position - index;
	return (clipAt[index] + (clipAt[index + 1] - clipAt[index]) * fraction) * clipDuration;
}

/** Speed at a clip time. */
export function curveRateAtClipTime(curve: SpeedCurve, clipTime: number): number {
	if (curve.sourceSpan <= 0) return 1;
	return evaluateCurveRate(curve.points, curveClipToSource(curve, clipTime) / curve.sourceSpan);
}

/** The part of a curve between source positions `from` and `to`, re-normalised to [0, 1]. */
export function cropCurve(curve: SpeedCurve, from: number, to: number): SpeedCurve {
	const start = Math.min(1, Math.max(0, from));
	const end = Math.min(1, Math.max(start, to));
	const width = end - start;
	if (width <= 1e-9) {
		const rate = evaluateCurveRate(curve.points, start);
		return { points: [{ x: 0, rate }, { x: 1, rate }], sourceSpan: 0 };
	}
	const inside = normalizeCurvePoints(curve.points).filter((point) => point.x > start && point.x < end);
	// Extra samples keep the cropped shape close to the original.
	const samples = Array.from({ length: 7 }, (_, i) => start + (width * (i + 1)) / 8);
	const xs = [start, ...inside.map((point) => point.x), ...samples, end].sort((a, b) => a - b);
	const points = normalizeCurvePoints(
		xs.map((x) => ({ x: (x - start) / width, rate: evaluateCurveRate(curve.points, x) })),
	);
	return { points, sourceSpan: curve.sourceSpan * width };
}

/** Scales the curve's time unit, e.g. from ticks to seconds (scale = 1 / ticksPerSecond). */
export function scaleCurveTime(curve: SpeedCurve, scale: number): SpeedCurve {
	return { ...curve, sourceSpan: curve.sourceSpan * scale };
}

export interface SpeedCurvePreset {
	id: string;
	name: string;
	points: SpeedCurvePoint[];
}

/** Original preset shapes (slow = < 1x, fast = > 1x). */
export const SPEED_CURVE_PRESETS: SpeedCurvePreset[] = [
	{
		id: "montage",
		name: "Montage",
		points: [
			{ x: 0, rate: 1 }, { x: 0.2, rate: 3 }, { x: 0.4, rate: 0.6 },
			{ x: 0.6, rate: 0.6 }, { x: 0.8, rate: 3 }, { x: 1, rate: 1 },
		],
	},
	{
		id: "hero",
		name: "Hero",
		points: [{ x: 0, rate: 2.5 }, { x: 0.35, rate: 2.5 }, { x: 0.5, rate: 0.3 }, { x: 0.65, rate: 2.5 }, { x: 1, rate: 2.5 }],
	},
	{
		id: "bullet",
		name: "Bullet",
		points: [{ x: 0, rate: 3 }, { x: 0.3, rate: 0.2 }, { x: 0.7, rate: 0.2 }, { x: 1, rate: 3 }],
	},
	{
		id: "jump-cut",
		name: "Jump Cut",
		points: [{ x: 0, rate: 1 }, { x: 0.4, rate: 1 }, { x: 0.5, rate: 6 }, { x: 0.6, rate: 1 }, { x: 1, rate: 1 }],
	},
	{
		id: "flash-in",
		name: "Flash In",
		points: [{ x: 0, rate: 6 }, { x: 0.35, rate: 1 }, { x: 1, rate: 1 }],
	},
	{
		id: "flash-out",
		name: "Flash Out",
		points: [{ x: 0, rate: 1 }, { x: 0.65, rate: 1 }, { x: 1, rate: 6 }],
	},
	{
		id: "ramp-up",
		name: "Ramp Up",
		points: [{ x: 0, rate: 0.5 }, { x: 1, rate: 3 }],
	},
	{
		id: "ramp-down",
		name: "Ramp Down",
		points: [{ x: 0, rate: 3 }, { x: 1, rate: 0.5 }],
	},
];
