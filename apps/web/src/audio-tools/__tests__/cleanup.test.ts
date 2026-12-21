import { describe, expect, test } from "bun:test";
import {
	applyCleanup,
	enhanceVoice,
	integratedLoudness,
	limitPeaks,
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

	test("a quiet track with loud clicks still reaches the target, peaks under -1 dBFS", () => {
		const x = sine(440, 4, 0.05);
		for (let i = SR / 4; i < x.length; i += SR / 2) x[i] = 0.95; // clicks
		const [out] = normalizeLoudness([x], SR, -14);
		expect(Math.abs(integratedLoudness([out], SR) - -14)).toBeLessThan(1);
		expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(10 ** (-1 / 20) + 1e-6);
	});

	test("the limiter only touches the peaks", () => {
		const x = sine(440, 2, 0.3);
		x[SR] = 1.5;
		const [out] = limitPeaks([x], SR);
		expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(10 ** (-1 / 20) + 1e-6);
		// Half a second away from the click the level is untouched.
		expect(rms(out, 0, SR / 2)).toBeCloseTo(rms(x, 0, SR / 2), 4);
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
	test("a bass-heavy music track keeps its loudness", () => {
		// Kick on every beat, snare every other, hiss: Enhance voice cuts the lows,
		// and must not leave the whole clip much quieter.
		const random = makeRandom(7);
		const x = new Float32Array(SR * 6);
		for (let i = 0; i < x.length; i++) {
			const t = i / SR;
			const pb = t % 0.5;
			const kick = Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-pb * 30)) * pb) * Math.exp(-pb * 12) * 0.8;
			const pb2 = (t - 0.5) % 1;
			const snare = t >= 0.5 ? random() * Math.exp(-pb2 * 25) * 0.35 : 0;
			x[i] = kick + snare + random() * 0.08;
		}
		const [out] = enhanceVoice([x], SR, 0.75);
		const change = integratedLoudness([out], SR) - integratedLoudness([x], SR);
		expect(Math.abs(change)).toBeLessThan(1.5);
		expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(10 ** (-1 / 20) + 1e-6);
	});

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
		expect(Math.abs(integratedLoudness([out], SR) - integratedLoudness([x], SR))).toBeLessThan(1);
	});

	test("does not make the hiss in pauses louder", () => {
		const random = makeRandom(5);
		const x = new Float32Array(SR * 6);
		for (let i = 0; i < x.length; i++) {
			const t = i / SR;
			const talking = t % 1 < 0.6;
			const voice = talking
				? 0.2 *
					(Math.sin(2 * Math.PI * 180 * t) + 0.5 * Math.sin(2 * Math.PI * 900 * t) + 0.3 * Math.sin(2 * Math.PI * 2500 * t)) *
					(0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t))
				: 0;
			x[i] = voice + random() * 0.02;
		}
		const pauseHiss = (a: Float32Array) => {
			let sum = 0;
			let n = 0;
			for (let k = 0; k < 6; k++) {
				for (let i = Math.floor((k + 0.7) * SR); i < Math.floor((k + 0.95) * SR); i++) {
					const v = a[i] - a[i - 1];
					sum += v * v;
					n++;
				}
			}
			return Math.sqrt(sum / n);
		};
		const [out] = enhanceVoice([x], SR, 0.75);
		expect(pauseHiss(out)).toBeLessThanOrEqual(pauseHiss(x));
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
