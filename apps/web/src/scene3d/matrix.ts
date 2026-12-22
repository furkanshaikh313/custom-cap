/** A 3x3 matrix, row by row. Maps flat points to flat points, with perspective. */
export type Matrix3 = readonly [
	number, number, number,
	number, number, number,
	number, number, number,
];

export interface Point {
	x: number;
	y: number;
}

/** `a` after `b`. */
export function multiply(a: Matrix3, b: Matrix3): Matrix3 {
	const cell = (row: number, column: number) =>
		a[row * 3] * b[column] +
		a[row * 3 + 1] * b[column + 3] +
		a[row * 3 + 2] * b[column + 6];
	return [
		cell(0, 0), cell(0, 1), cell(0, 2),
		cell(1, 0), cell(1, 1), cell(1, 2),
		cell(2, 0), cell(2, 1), cell(2, 2),
	];
}

/** Null when the matrix squashes everything onto a line, such as a layer seen edge-on. */
export function invert(m: Matrix3): Matrix3 | null {
	const [a, b, c, d, e, f, g, h, i] = m;
	const A = e * i - f * h;
	const B = f * g - d * i;
	const C = d * h - e * g;
	const determinant = a * A + b * B + c * C;
	if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-9) return null;
	return [
		A, c * h - b * i, b * f - c * e,
		B, a * i - c * g, c * d - a * f,
		C, b * g - a * h, a * e - b * d,
	].map((value) => value / determinant) as unknown as Matrix3;
}

export function applyMatrix(m: Matrix3, { x, y }: Point): Point & { w: number } {
	const w = m[6] * x + m[7] * y + m[8];
	return {
		x: (m[0] * x + m[1] * y + m[2]) / w,
		y: (m[3] * x + m[4] * y + m[5]) / w,
		w,
	};
}
