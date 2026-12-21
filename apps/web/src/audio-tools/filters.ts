/** RBJ-cookbook biquads, run in direct form I over a whole channel. */
export interface Biquad {
	b0: number;
	b1: number;
	b2: number;
	a1: number;
	a2: number;
}

function normalise(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Biquad {
	return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

export function highPass(sampleRate: number, frequency: number, q = Math.SQRT1_2): Biquad {
	const w = (2 * Math.PI * frequency) / sampleRate;
	const alpha = Math.sin(w) / (2 * q);
	const cos = Math.cos(w);
	return normalise((1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
}

export function peaking(sampleRate: number, frequency: number, gainDb: number, q: number): Biquad {
	const a = 10 ** (gainDb / 40);
	const w = (2 * Math.PI * frequency) / sampleRate;
	const alpha = Math.sin(w) / (2 * q);
	const cos = Math.cos(w);
	return normalise(1 + alpha * a, -2 * cos, 1 - alpha * a, 1 + alpha / a, -2 * cos, 1 - alpha / a);
}

export function highShelf(sampleRate: number, frequency: number, gainDb: number, q = Math.SQRT1_2): Biquad {
	const a = 10 ** (gainDb / 40);
	const w = (2 * Math.PI * frequency) / sampleRate;
	const alpha = Math.sin(w) / (2 * q);
	const cos = Math.cos(w);
	const root = 2 * Math.sqrt(a) * alpha;
	return normalise(
		a * (a + 1 + (a - 1) * cos + root),
		-2 * a * (a - 1 + (a + 1) * cos),
		a * (a + 1 + (a - 1) * cos - root),
		a + 1 - (a - 1) * cos + root,
		2 * (a - 1 - (a + 1) * cos),
		a + 1 - (a - 1) * cos - root,
	);
}

export function runBiquad(input: Float32Array, filter: Biquad): Float32Array {
	const out = new Float32Array(input.length);
	let x1 = 0;
	let x2 = 0;
	let y1 = 0;
	let y2 = 0;
	for (let i = 0; i < input.length; i++) {
		const x = input[i];
		const y = filter.b0 * x + filter.b1 * x1 + filter.b2 * x2 - filter.a1 * y1 - filter.a2 * y2;
		x2 = x1;
		x1 = x;
		y2 = y1;
		y1 = y;
		out[i] = y;
	}
	return out;
}
