/**
 * Curves: control points per channel, stored as "x,y;x,y" strings in [0, 1].
 * The shader receives CURVE_SAMPLES evenly spaced samples per channel.
 */

export const CURVE_SAMPLES = 15;
export const CURVE_CHANNELS = ["luma", "red", "green", "blue"] as const;
export type CurveChannel = (typeof CURVE_CHANNELS)[number];
export interface CurvePoint {
	x: number;
	y: number;
}

export const IDENTITY_CURVE = "0,0;1,1";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export function parseCurvePoints(value: unknown): CurvePoint[] {
	const points = String(value ?? "")
		.split(";")
		.map((pair) => pair.split(",").map(Number))
		.filter((pair) => pair.length === 2 && pair.every(Number.isFinite))
		.map(([x, y]) => ({ x: clamp01(x), y: clamp01(y) }))
		.sort((a, b) => a.x - b.x);
	// Drop points that share an x with the one before.
	const unique = points.filter((point, index) => index === 0 || point.x - points[index - 1].x > 1e-4);
	return unique.length >= 2 ? unique : [{ x: 0, y: 0 }, { x: 1, y: 1 }];
}

export function formatCurvePoints(points: CurvePoint[]): string {
	return [...points]
		.sort((a, b) => a.x - b.x)
		.map((point) => `${round(point.x)},${round(point.y)}`)
		.join(";");
}

const round = (value: number) => Math.round(clamp01(value) * 1000) / 1000;

/** Monotone cubic (Fritsch–Carlson) through the points; flat outside them. */
export function evaluateCurve(points: CurvePoint[], x: number): number {
	const n = points.length;
	if (x <= points[0].x) return points[0].y;
	if (x >= points[n - 1].x) return points[n - 1].y;
	const slopes: number[] = [];
	for (let i = 0; i < n - 1; i++) {
		slopes.push((points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x));
	}
	const tangents = points.map((_, i) => {
		if (i === 0) return slopes[0];
		if (i === n - 1) return slopes[n - 2];
		const a = slopes[i - 1];
		const b = slopes[i];
		return a * b <= 0 ? 0 : (a + b) / 2;
	});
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
	let i = 0;
	while (i < n - 2 && x > points[i + 1].x) i++;
	const p0 = points[i];
	const p1 = points[i + 1];
	const h = p1.x - p0.x;
	const t = (x - p0.x) / h;
	const t2 = t * t;
	const t3 = t2 * t;
	const y =
		(2 * t3 - 3 * t2 + 1) * p0.y +
		(t3 - 2 * t2 + t) * h * tangents[i] +
		(-2 * t3 + 3 * t2) * p1.y +
		(t3 - t2) * h * tangents[i + 1];
	return clamp01(y);
}

export function sampleCurve(value: unknown): number[] {
	const points = parseCurvePoints(value);
	return Array.from({ length: CURVE_SAMPLES }, (_, i) =>
		evaluateCurve(points, i / (CURVE_SAMPLES - 1)),
	);
}
