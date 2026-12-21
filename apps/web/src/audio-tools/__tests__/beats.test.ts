import { describe, expect, test } from "bun:test";
import { detectBeats } from "@/audio-tools/beats";

function clickTrack({ bpm, seconds, sampleRate = 44100, offset = 0, accentEvery = 0 }: {
	bpm: number; seconds: number; sampleRate?: number; offset?: number; accentEvery?: number;
}) {
	const data = new Float32Array(seconds * sampleRate);
	let seed = 7;
	const noise = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
	const period = 60 / bpm;
	for (let i = 0; i < data.length; i++) {
		const t = i / sampleRate - offset;
		data[i] = noise() * 0.02;
		if (t < 0) continue;
		const beat = Math.floor(t / period);
		const local = t - beat * period;
		const level = accentEvery && beat % accentEvery === 0 ? 1 : 0.5;
		data[i] += Math.sin(2 * Math.PI * 80 * local) * Math.exp(-local * 30) * level;
	}
	return data;
}

describe("beat detection", () => {
	for (const bpm of [90, 120, 128, 150]) {
		test(`finds ${bpm} BPM and beats on the clicks`, () => {
			const result = detectBeats([clickTrack({ bpm, seconds: 12, offset: 0.25 })], 44100);
			expect(Math.abs(result.bpm - bpm)).toBeLessThan(2);
			const period = 60 / bpm;
			for (const time of result.beats) {
				const phase = (((time - 0.25) % period) + period) % period;
				expect(Math.min(phase, period - phase)).toBeLessThan(0.035);
			}
			expect(result.beats.length).toBeGreaterThan((12 - 0.5) / period - 2);
		});
	}

	test("downbeats are every fourth beat, on the accented ones", () => {
		const result = detectBeats([clickTrack({ bpm: 120, seconds: 12, accentEvery: 4 })], 44100);
		expect(result.downbeats.length).toBeGreaterThanOrEqual(5);
		for (const time of result.downbeats) {
			const bar = time / 2;
			expect(Math.abs(bar - Math.round(bar))).toBeLessThan(0.02);
		}
	});

	test("a kick on every beat with a snare on every other one is still every beat", () => {
		// Same recipe as test-media/beat-120bpm-with-hiss.wav: swept kick, snare, tone and hiss.
		const sr = 44100;
		const data = new Float32Array(sr * 12);
		let seed = 1;
		const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
		for (let i = 0; i < data.length; i++) {
			const t = i / sr;
			const pb = t % 0.5;
			const kick = Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-pb * 30)) * pb) * Math.exp(-pb * 12) * 0.8;
			const pb2 = (t - 0.5) % 1;
			const snare = t >= 0.5 ? random() * Math.exp(-pb2 * 25) * 0.35 : 0;
			const tone = 0.15 * Math.sin(2 * Math.PI * 220 * t) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.25 * t));
			data[i] = kick + snare + tone + random() * 0.08;
		}
		const result = detectBeats([data], sr);
		expect(Math.abs(result.bpm - 120)).toBeLessThan(2);
		for (const time of result.beats) {
			const phase = time % 0.5;
			expect(Math.min(phase, 0.5 - phase)).toBeLessThan(0.035);
		}
		// Snare is on the off beats (0.5, 1.5, ...), so bars start on whole seconds.
		expect(result.downbeats.length).toBeGreaterThan(3);
		for (const time of result.downbeats) {
			const phase = time % 1;
			expect(Math.min(phase, 1 - phase)).toBeLessThan(0.035);
		}
	});

	test("silence gives no beats", () => {
		const result = detectBeats([new Float32Array(44100 * 3)], 44100);
		expect(result.beats).toEqual([]);
		expect(result.bpm).toBe(0);
	});
});
