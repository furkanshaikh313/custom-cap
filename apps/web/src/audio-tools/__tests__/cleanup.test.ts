import { describe, expect, test } from "bun:test";
import {
	applyCleanup,
	enhanceVoice,
	integratedLoudness,
	normalizeLoudness,
	reduceNoise,
} from "@/audio-tools/cleanup";

const SR = 44100;
function makeRandom(seed = 3) {
	return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
}
const sine = (freq: number, seconds: number, amp: number) =>
	Float32Array.from({ length: seconds * SR }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / SR));
const rms = (x: Float32Array, from = 0, to = x.length) => {
	let s = 0;
	for (let i = from; i < to; i++) s += x[i] * x[i];
	return Math.sqrt(s / (to - from));
};

describe("loudness", () => {
	test("a 1 kHz sine at -20 dBFS peak measures about -23 LUFS", () => {
		// BS.1770: a 0 dBFS 1 kHz sine is -3.01 LUFS; -20 dB peak gives about -23.
		const loudness = integratedLoudness([sine(1000, 5, 0.1)], SR);
		expect(loudness).toBeGreaterThan(-24);
		expect(loudness).toBeLessThan(-22);
	});

	test("normalizing reaches -14 LUFS without clipping", () => {
		const [out] = normalizeLoudness([sine(440, 4, 0.05)], SR, -14);
		expect(Math.abs(integratedLoudness([out], SR) - -14)).toBeLessThan(0.5);
		expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(0.9);
	});

	test("a peaky signal is held at -1 dBFS instead", () => {
		const x = new Float32Array(SR * 2);
		x[SR] = 0.5;
		const [out] = normalizeLoudness([x], SR, -14);
		expect(Math.max(...out.map(Math.abs))).toBeCloseTo(10 ** (-1 / 20), 3);
	});
});

describe("noise reduction", () => {
	test("removes steady hiss but keeps a tone that starts later", () => {
		const random = makeRandom();
		const x = new Float32Array(SR * 4);
		for (let i = 0; i < x.length; i++) {
			x[i] = random() * 0.05;
			if (i > SR * 2) x[i] += 0.3 * Math.sin((2 * Math.PI * 440 * i) / SR);
		}
		const out = reduceNoise(x, SR);
		const noiseBefore = rms(x, SR * 0.5, SR * 1.5);
		const noiseAfter = rms(out, SR * 0.5, SR * 1.5);
		expect(20 * Math.log10(noiseAfter / noiseBefore)).toBeLessThan(-12);
		const toneBefore = rms(x, SR * 2.5, SR * 3.5);
		const toneAfter = rms(out, SR * 2.5, SR * 3.5);
		expect(Math.abs(20 * Math.log10(toneAfter / toneBefore))).toBeLessThan(1.5);
	});

	test("keeps the clip length", () => {
		expect(reduceNoise(new Float32Array(12345), SR).length).toBe(12345);
	});
});

describe("enhance voice", () => {
	test("boosts presence relative to low mids, at about the same level", () => {
		const x = new Float32Array(SR * 2);
		const low = sine(300, 2, 0.05);
		const high = sine(3200, 2, 0.05);
		for (let i = 0; i < x.length; i++) x[i] = low[i] + high[i];
		const [out] = enhanceVoice([x], SR, 0.75);
		// Measure each band by filtering with a crude DFT at that frequency.
		const band = (signal: Float32Array, freq: number) => {
			let re = 0;
			let im = 0;
			for (let i = SR / 2; i < SR * 1.5; i++) {
				re += signal[i] * Math.cos((2 * Math.PI * freq * i) / SR);
				im += signal[i] * Math.sin((2 * Math.PI * freq * i) / SR);
			}
			return Math.hypot(re, im);
		};
		const tiltBefore = band(x, 3200) / band(x, 300);
		const tiltAfter = band(out, 3200) / band(out, 300);
		expect(20 * Math.log10(tiltAfter / tiltBefore)).toBeGreaterThan(5);
		expect(Math.abs(20 * Math.log10(rms(out) / rms(x)))).toBeLessThan(1);
	});

	test("intensity 0 is a no-op", () => {
		const x = sine(500, 1, 0.3);
		expect(enhanceVoice([x], SR, 0)[0]).toBe(x);
	});
});

test("applyCleanup with everything off returns the input", () => {
	const x = [sine(500, 1, 0.3)];
	expect(
		applyCleanup(x, SR, { normalizeLoudness: false, enhanceVoice: false, enhanceVoiceIntensity: 75, reduceNoise: false }),
	).toBe(x);
});
