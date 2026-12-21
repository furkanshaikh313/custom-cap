import { fft, hann } from "./fft";
import { highPass, highShelf, peaking, runBiquad } from "./filters";

/**
 * Clip audio cleanup, mirroring CapCut's Basic audio options:
 * Normalize loudness, Enhance voice (with intensity) and Reduce noise.
 * Everything is plain DSP — no learned models.
 */
export interface AudioCleanupSettings {
	normalizeLoudness: boolean;
	enhanceVoice: boolean;
	/** 0..100, CapCut's default is 75. */
	enhanceVoiceIntensity: number;
	reduceNoise: boolean;
}

export const LOUDNESS_TARGET_LUFS = -14;
const PEAK_CEILING = 10 ** (-1 / 20);

export function isCleanupActive(settings: AudioCleanupSettings): boolean {
	return settings.normalizeLoudness || settings.enhanceVoice || settings.reduceNoise;
}

export function applyCleanup(
	channels: Float32Array[],
	sampleRate: number,
	settings: AudioCleanupSettings,
): Float32Array[] {
	let out = channels;
	if (settings.reduceNoise) {
		out = out.map((channel) => reduceNoise(channel, sampleRate, { strength: 1 }));
	}
	if (settings.enhanceVoice) {
		const intensity = Math.max(0, Math.min(1, settings.enhanceVoiceIntensity / 100));
		out = enhanceVoice(out, sampleRate, intensity);
	}
	if (settings.normalizeLoudness) {
		out = normalizeLoudness(out, sampleRate, LOUDNESS_TARGET_LUFS);
	}
	return out;
}

// ------------------------------------------------------------ noise reduction

const NR_FRAME = 2048;
const NR_HOP = NR_FRAME / 4;
const PROFILE_FRAMES = 2000;
/** Most a clip is ever turned up, so near-silent clips don't become hiss. */
const MAX_MAKEUP_DB = 20;

/**
 * Spectral gating. The noise floor of each frequency bin is its 15th-percentile
 * magnitude over the clip (steady hiss and hum sit there; speech and music rise
 * above it). Each bin is then attenuated by how close it is to that floor, with
 * gains smoothed over time and frequency to avoid "musical noise".
 */
export function reduceNoise(
	input: Float32Array,
	sampleRate: number,
	{ strength = 1, floorDb = -24 }: { strength?: number; floorDb?: number } = {},
): Float32Array {
	void sampleRate;
	const bins = NR_FRAME / 2 + 1;
	const window = hann(NR_FRAME);
	const padded = new Float32Array(input.length + NR_FRAME * 2);
	padded.set(input, NR_FRAME);
	const frames = Math.floor((padded.length - NR_FRAME) / NR_HOP) + 1;
	if (frames < 4) return input.slice();

	const re = new Float64Array(NR_FRAME);
	const im = new Float64Array(NR_FRAME);
	const analyse = (f: number) => {
		for (let i = 0; i < NR_FRAME; i++) {
			re[i] = padded[f * NR_HOP + i] * window[i];
			im[i] = 0;
		}
		fft(re, im);
	};

	// Pass 1: noise profile from at most PROFILE_FRAMES evenly spaced frames
	// (skipping the silent padding), so memory stays flat for long clips.
	const first = 4;
	const last = Math.max(first + 1, frames - 4);
	const stride = Math.max(1, Math.floor((last - first) / PROFILE_FRAMES));
	const samples: Float32Array[] = [];
	for (let f = first; f < last; f += stride) {
		analyse(f);
		const mag = new Float32Array(bins);
		for (let k = 0; k < bins; k++) mag[k] = Math.hypot(re[k], im[k]);
		samples.push(mag);
	}
	const noise = new Float32Array(bins);
	const column = new Float32Array(samples.length);
	for (let k = 0; k < bins; k++) {
		for (let f = 0; f < samples.length; f++) column[f] = samples[f][k];
		column.sort();
		noise[k] = column[Math.floor(column.length * 0.15)] ?? 0;
	}

	// Pass 2: gate each frame and overlap-add.
	const floor = 10 ** (floorDb / 20);
	const overSubtraction = 1.5 + strength;
	const mix = Math.max(0, Math.min(1, strength));
	const previousGain = new Float32Array(bins).fill(1);
	const raw = new Float32Array(bins);
	const gain = new Float32Array(bins);
	const output = new Float32Array(padded.length);
	for (let f = 0; f < frames; f++) {
		analyse(f);
		for (let k = 0; k < bins; k++) {
			const magnitude = Math.hypot(re[k], im[k]);
			raw[k] = Math.max(floor, 1 - (noise[k] * overSubtraction) / Math.max(magnitude, 1e-12));
		}
		// Smooth across neighbouring bins, then over time (fast attack, slower release).
		for (let k = 0; k < bins; k++) {
			const smoothed = (raw[Math.max(0, k - 1)] + 2 * raw[k] + raw[Math.min(bins - 1, k + 1)]) / 4;
			const coefficient = smoothed > previousGain[k] ? 0.7 : 0.25;
			gain[k] = previousGain[k] + (smoothed - previousGain[k]) * coefficient;
			previousGain[k] = gain[k];
		}
		for (let k = 0; k < NR_FRAME; k++) {
			const g = 1 - mix + mix * gain[k < bins ? k : NR_FRAME - k];
			re[k] *= g;
			im[k] *= g;
		}
		fft(re, im, true);
		for (let i = 0; i < NR_FRAME; i++) output[f * NR_HOP + i] += re[i] * window[i];
	}
	// Hann analysis + synthesis at 75% overlap sums to 1.5.
	const result = new Float32Array(input.length);
	for (let i = 0; i < input.length; i++) result[i] = output[i + NR_FRAME] / 1.5;
	return result;
}

// --------------------------------------------------------------- enhance voice

/**
 * Voice enhancement: rumble cut, less boxiness, more presence and air, gentle
 * compression and light de-noising, all scaled by intensity, then matched back
 * to the input's loudness so the slider changes tone rather than volume.
 */
export function enhanceVoice(channels: Float32Array[], sampleRate: number, intensity: number): Float32Array[] {
	if (intensity <= 0) return channels;
	const before = integratedLoudness(channels, sampleRate);
	const processed = channels.map((channel) => {
		let x = reduceNoise(channel, sampleRate, { strength: intensity });
		x = runBiquad(x, highPass(sampleRate, 70 + 30 * intensity));
		x = runBiquad(x, peaking(sampleRate, 300, -4 * intensity, 1));
		x = runBiquad(x, peaking(sampleRate, 3200, 5 * intensity, 0.8));
		x = runBiquad(x, highShelf(sampleRate, Math.min(10000, sampleRate * 0.4), 3 * intensity));
		return x;
	});
	const compressed = compress(processed, sampleRate, {
		thresholdDb: -26,
		ratio: 1 + 2.5 * intensity,
	});
	// The presence boost and compression lift the noise floor too, so gate the
	// result once more against the floor it now has.
	const cleaned = compressed.map((channel) => reduceNoise(channel, sampleRate, { strength: intensity }));
	// Keep the perceived loudness (LUFS) the clip had, then catch peaks.
	const after = integratedLoudness(cleaned, sampleRate);
	if (!Number.isFinite(before) || !Number.isFinite(after)) return limitPeaks(cleaned, sampleRate);
	return gainToLoudness(cleaned, sampleRate, after, before);
}

function compress(
	channels: Float32Array[],
	sampleRate: number,
	{ thresholdDb, ratio }: { thresholdDb: number; ratio: number },
): Float32Array[] {
	const attack = Math.exp(-1 / (0.005 * sampleRate));
	const release = Math.exp(-1 / (0.15 * sampleRate));
	const length = channels[0]?.length ?? 0;
	const gains = new Float32Array(length);
	let envelope = 0;
	for (let i = 0; i < length; i++) {
		let level = 0;
		for (const channel of channels) level = Math.max(level, Math.abs(channel[i]));
		envelope = level > envelope ? attack * envelope + (1 - attack) * level : release * envelope + (1 - release) * level;
		const db = 20 * Math.log10(Math.max(envelope, 1e-9));
		const over = db - thresholdDb;
		gains[i] = over > 0 ? 10 ** ((-over * (1 - 1 / ratio)) / 20) : 1;
	}
	return channels.map((channel) => {
		const out = new Float32Array(length);
		for (let i = 0; i < length; i++) out[i] = channel[i] * gains[i];
		return out;
	});
}

// ---------------------------------------------------------- loudness (BS.1770)

/** K-weighting: the BS.1770 head shelf and RLB high-pass, designed for any sample rate. */
function kWeight(channel: Float32Array, sampleRate: number): Float32Array {
	const shelf = highShelf(sampleRate, 1681.974450955533, 3.999843853973347, 0.7071752369554196);
	const rlb = highPass(sampleRate, 38.13547087602444, 0.5003270373238773);
	return runBiquad(runBiquad(channel, shelf), rlb);
}

/** Integrated loudness in LUFS (gated, 400 ms blocks with 75% overlap). -Infinity for silence. */
export function integratedLoudness(channels: Float32Array[], sampleRate: number): number {
	const weighted = channels.map((channel) => kWeight(channel, sampleRate));
	const block = Math.round(0.4 * sampleRate);
	const step = Math.round(0.1 * sampleRate);
	const length = weighted[0]?.length ?? 0;
	const powers: number[] = [];
	for (let start = 0; start + block <= length; start += step) {
		let power = 0;
		for (const channel of weighted) {
			let sum = 0;
			for (let i = start; i < start + block; i++) sum += channel[i] * channel[i];
			power += sum / block;
		}
		powers.push(power);
	}
	if (powers.length === 0) {
		// Shorter than one block: measure the whole thing.
		let power = 0;
		for (const channel of weighted) {
			let sum = 0;
			for (const v of channel) sum += v * v;
			power += sum / Math.max(1, channel.length);
		}
		powers.push(power);
	}
	const loudness = (power: number) => -0.691 + 10 * Math.log10(power);
	const absolute = powers.filter((power) => loudness(power) > -70);
	if (absolute.length === 0) return -Infinity;
	const mean = absolute.reduce((a, b) => a + b, 0) / absolute.length;
	const relative = absolute.filter((power) => loudness(power) > loudness(mean) - 10);
	const gated = relative.reduce((a, b) => a + b, 0) / Math.max(1, relative.length);
	return loudness(gated);
}

export function normalizeLoudness(channels: Float32Array[], sampleRate: number, targetLufs: number): Float32Array[] {
	const current = integratedLoudness(channels, sampleRate);
	if (!Number.isFinite(current)) return channels;
	return gainToLoudness(channels, sampleRate, current, targetLufs);
}

/**
 * Turns the clip up or down to a loudness, with stray peaks caught by the
 * limiter at -1 dBFS. The limiter takes a little loudness away, so measure
 * again and top up (at most MAX_MAKEUP_DB in all).
 */
function gainToLoudness(
	channels: Float32Array[],
	sampleRate: number,
	currentLufs: number,
	targetLufs: number,
): Float32Array[] {
	let gainDb = Math.min(MAX_MAKEUP_DB, targetLufs - currentLufs);
	let out = channels;
	for (let pass = 0; pass < 3; pass++) {
		out = limitPeaks(
			channels.map((channel) => scale(channel, 10 ** (gainDb / 20))),
			sampleRate,
		);
		const reached = integratedLoudness(out, sampleRate);
		const missing = targetLufs - reached;
		if (!Number.isFinite(reached) || Math.abs(missing) < 0.3 || gainDb >= MAX_MAKEUP_DB) break;
		gainDb = Math.min(MAX_MAKEUP_DB, gainDb + missing);
	}
	return out;
}

// -------------------------------------------------------------------- helpers

function rms(channels: Float32Array[]): number {
	let sum = 0;
	let count = 0;
	for (const channel of channels) {
		for (const v of channel) sum += v * v;
		count += channel.length;
	}
	return Math.sqrt(sum / Math.max(1, count));
}

function scale(channel: Float32Array, gain: number): Float32Array {
	const out = new Float32Array(channel.length);
	for (let i = 0; i < channel.length; i++) out[i] = channel[i] * gain;
	return out;
}

/**
 * Look-ahead peak limiter: turns down only the moments that would pass the
 * ceiling (5 ms look-ahead, smooth ramps, 80 ms release) instead of the whole clip.
 */
export function limitPeaks(channels: Float32Array[], sampleRate: number, ceiling = PEAK_CEILING): Float32Array[] {
	const length = channels[0]?.length ?? 0;
	if (!length) return channels;
	const need = new Float32Array(length);
	let over = false;
	for (let i = 0; i < length; i++) {
		let level = 0;
		for (const channel of channels) level = Math.max(level, Math.abs(channel[i]));
		need[i] = level > ceiling ? ceiling / level : 1;
		if (need[i] < 1) over = true;
	}
	if (!over) return channels;

	const look = Math.max(1, Math.round(0.005 * sampleRate));
	// Sliding minimum over [i - look, i + look] (monotonic deque).
	const windowMin = new Float32Array(length);
	const deque = new Int32Array(length);
	let head = 0;
	let tail = 0;
	let next = 0;
	for (let i = 0; i < length; i++) {
		const right = Math.min(length - 1, i + look);
		while (next <= right) {
			while (tail > head && need[deque[tail - 1]] >= need[next]) tail--;
			deque[tail++] = next++;
		}
		while (deque[head] < i - look) head++;
		windowMin[i] = need[deque[head]];
	}
	// Average over half the window: every sample in it still meets its own need,
	// and the gain ramps instead of jumping.
	const half = Math.max(1, Math.floor(look / 2));
	const gain = new Float32Array(length);
	let sum = 0;
	for (let i = 0; i < Math.min(length, half); i++) sum += windowMin[i];
	for (let i = 0; i < length; i++) {
		const addAt = i + half;
		const dropAt = i - half - 1;
		if (addAt < length) sum += windowMin[addAt];
		if (dropAt >= 0) sum -= windowMin[dropAt];
		const count = Math.min(length - 1, addAt) - Math.max(0, i - half) + 1;
		gain[i] = sum / count;
	}
	// Slow recovery after a peak.
	const release = 1 - Math.exp(-1 / (0.08 * sampleRate));
	for (let i = 1; i < length; i++) gain[i] = Math.min(gain[i], gain[i - 1] + (1 - gain[i - 1]) * release);

	return channels.map((channel) => {
		const out = new Float32Array(length);
		for (let i = 0; i < length; i++) {
			const v = channel[i] * gain[i];
			out[i] = v > ceiling ? ceiling : v < -ceiling ? -ceiling : v;
		}
		return out;
	});
}
