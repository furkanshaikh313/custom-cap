/**
 * Affine colour matrices for filter looks. A matrix is 3 rows of
 * [r, g, b, offset] applied to sRGB values in [0, 1].
 */
export type ColorMatrix = [
	[number, number, number, number],
	[number, number, number, number],
	[number, number, number, number],
];

export type ColorOp =
	| { op: "saturation"; amount: number }
	| { op: "contrast"; amount: number }
	| { op: "brightness"; amount: number }
	| { op: "warmth"; amount: number }
	| { op: "tint"; amount: number }
	| { op: "gain"; r: number; g: number; b: number }
	| { op: "lift"; r: number; g: number; b: number }
	| { op: "sepia" }
	| { op: "mix"; matrix: ColorMatrix };

const LUMA = [0.2126, 0.7152, 0.0722] as const;

export const IDENTITY_MATRIX: ColorMatrix = [
	[1, 0, 0, 0],
	[0, 1, 0, 0],
	[0, 0, 1, 0],
];

function opToMatrix(op: ColorOp): ColorMatrix {
	switch (op.op) {
		case "saturation": {
			const s = op.amount;
			const row = (i: number): [number, number, number, number] => [
				(1 - s) * LUMA[0] + (i === 0 ? s : 0),
				(1 - s) * LUMA[1] + (i === 1 ? s : 0),
				(1 - s) * LUMA[2] + (i === 2 ? s : 0),
				0,
			];
			return [row(0), row(1), row(2)];
		}
		case "contrast": {
			const c = op.amount;
			const o = 0.5 * (1 - c);
			return [
				[c, 0, 0, o],
				[0, c, 0, o],
				[0, 0, c, o],
			];
		}
		case "brightness":
			return [
				[1, 0, 0, op.amount],
				[0, 1, 0, op.amount],
				[0, 0, 1, op.amount],
			];
		case "warmth":
			return [
				[1 + op.amount, 0, 0, 0],
				[0, 1, 0, 0],
				[0, 0, 1 - op.amount, 0],
			];
		case "tint":
			return [
				[1, 0, 0, 0],
				[0, 1 - op.amount, 0, 0],
				[0, 0, 1, 0],
			];
		case "gain":
			return [
				[op.r, 0, 0, 0],
				[0, op.g, 0, 0],
				[0, 0, op.b, 0],
			];
		case "lift":
			return [
				[1, 0, 0, op.r],
				[0, 1, 0, op.g],
				[0, 0, 1, op.b],
			];
		case "sepia":
			return [
				[0.393, 0.769, 0.189, 0],
				[0.349, 0.686, 0.168, 0],
				[0.272, 0.534, 0.131, 0],
			];
		case "mix":
			return op.matrix;
	}
}

/** Returns `a ∘ b`: applies `b` first, then `a`. */
export function multiplyColorMatrices(a: ColorMatrix, b: ColorMatrix): ColorMatrix {
	const out = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] as ColorMatrix;
	for (let row = 0; row < 3; row++) {
		for (let col = 0; col < 4; col++) {
			let value = col === 3 ? a[row][3] : 0;
			for (let k = 0; k < 3; k++) {
				value += a[row][k] * b[k][col];
			}
			out[row][col] = value;
		}
	}
	return out;
}

/** Composes ops in order (the first op is applied first). */
export function composeColorOps(ops: ColorOp[]): ColorMatrix {
	return ops.reduce<ColorMatrix>(
		(matrix, op) => multiplyColorMatrices(opToMatrix(op), matrix),
		IDENTITY_MATRIX,
	);
}

export function applyColorMatrix(
	matrix: ColorMatrix,
	[r, g, b]: [number, number, number],
): [number, number, number] {
	return matrix.map((row) => row[0] * r + row[1] * g + row[2] * b + row[3]) as [
		number,
		number,
		number,
	];
}
