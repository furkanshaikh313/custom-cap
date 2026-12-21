import { fft, hann, toMono } from "./fft";

/**
 * Beat detection: spectral-flux onset envelope, tempo from its autocorrelation,
 * then the beat phase that best lines up with the onsets. All times are seconds
 * into the source audio.
 */
export interface BeatAnalysis {
	bpm: number;
	/** Every beat ("Beats 2" in CapCut). */
	beats: number[];
	/** First beat of each bar of four ("Beats 1"). */
	downbeats: number[];
}

const FRAME = 512;
const HOP = 128;
const MIN_BPM = 60;
const MAX_BPM = 200;
/** Where in a frame the flux peak sits relative to the hit, in hops (measured on click tracks). */
const ONSET_OFFSET_FRAMES = 2.5;

/** Analysis rate: downsample to ~11 kHz first, which is plenty for rhythm. */
function decimate(samples: Float32Array, sampleRate: number): { data: Float32Array; rate: number } {
	const factor = Math.max(1, Math.floor(sampleRate / 11025));
	if (factor === 1) return { data: samples, rate: sampleRate };
	const data = new Float32Array(Math.floor(samples.length / factor));
	for (let i = 0; i < data.length; i++) {
		let sum = 0;
		for (let k = 0; k < factor; k++) sum += samples[i * factor + k];
		data[i] = sum / factor;
	}
	return { data, rate: sampleRate / factor };
}

/** Log-spaced band edges (in bins) so bass, mids and highs each get a say. */
function bandEdges(rate: number): number[] {
	const hz = [0, 150, 400, 1000, 2500, 6000, rate / 2];
	return hz.map((f) => Math.min(FRAME / 2, Math.max(1, Math.round((f / rate) * FRAME))));
}

/**
 * Onset strength per frame. Spectral flux is measured per band, each band is
 * normalised by its own typical level, then the bands are summed: a kick drum
 * in the bass band counts as much as a snare or hi-hat, and steady hiss cancels
 * out.
 */
export function onsetEnvelope(
	samples: Float32Array,
	sampleRate: number,
): { envelope: Float64Array; low: Float64Array; high: Float64Array; frameRate: number } {
	const { data, rate } = decimate(samples, sampleRate);
	const window = hann(FRAME);
	const frames = Math.max(0, Math.floor((data.length - FRAME) / HOP) + 1);
	const edges = bandEdges(rate);
	const bandCount = edges.length - 1;
	const bandFlux = Array.from({ length: bandCount }, () => new Float64Array(frames));
	let previous = new Float64Array(FRAME / 2);
	const re = new Float64Array(FRAME);
	const im = new Float64Array(FRAME);
	for (let f = 0; f < frames; f++) {
		const offset = f * HOP;
		for (let i = 0; i < FRAME; i++) {
			re[i] = data[offset + i] * window[i];
			im[i] = 0;
		}
		fft(re, im);
		const magnitudes = new Float64Array(FRAME / 2);
		for (let k = 1; k < FRAME / 2; k++) magnitudes[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
		{
			// Frame 0 compares against silence, so a hit right at the start still counts.
			for (let b = 0; b < bandCount; b++) {
				let flux = 0;
				for (let k = edges[b]; k < edges[b + 1]; k++) {
					const rise = magnitudes[k] - previous[k];
					if (rise > 0) flux += rise;
				}
				bandFlux[b][f] = flux / Math.max(1, edges[b + 1] - edges[b]);
			}
		}
		previous = magnitudes;
	}

	const envelope = new Float64Array(frames);
	const low = new Float64Array(frames); // < 400 Hz: kick, bass
	const high = new Float64Array(frames); // > 1 kHz: snare, claps, hats
	const radius = 8;
	for (const [band, flux] of bandFlux.entries()) {
		// Keep only rises above the local average, then scale by the band's spread.
		const peaks = new Float64Array(frames);
		for (let f = 0; f < frames; f++) {
			let sum = 0;
			let count = 0;
			for (let k = Math.max(0, f - radius); k <= Math.min(frames - 1, f + radius); k++) {
				sum += flux[k];
				count++;
			}
			peaks[f] = Math.max(0, flux[f] - sum / count);
		}
		let mean = 0;
		for (const v of peaks) mean += v;
		mean /= Math.max(1, frames);
		let variance = 0;
		for (const v of peaks) variance += (v - mean) ** 2;
		const spread = Math.sqrt(variance / Math.max(1, frames));
		if (spread < 1e-6) continue;
		for (let f = 0; f < frames; f++) {
			const value = peaks[f] / spread;
			envelope[f] += value;
			if (band <= 1) low[f] += value;
			else if (band >= 3) high[f] += value;
		}
	}
	return { envelope, low, high, frameRate: rate / HOP };
}

export function autocorrelation(envelope: Float64Array, lag: number): number {
	const whole = Math.floor(lag);
	const fraction = lag - whole;
	let sum = 0;
	let count = 0;
	for (let i = whole + 1; i < envelope.length; i++) {
		const delayed = envelope[i - whole] * (1 - fraction) + envelope[i - whole - 1] * fraction;
		sum += envelope[i] * delayed;
		count++;
	}
	return count > 0 ? sum / count : 0;
}

/**
 * Tempo period in frames. Each candidate also collects its second and fourth
 * harmonics, so the true beat wins over half or double tempo, with a mild
 * preference for 80-160 BPM like most music.
 */
function estimatePeriod(envelope: Float64Array, frameRate: number): number {
	const minLag = (60 / MAX_BPM) * frameRate;
	const maxLag = Math.min(envelope.length / 3, (60 / MIN_BPM) * frameRate);
	let bestLag = minLag;
	let bestScore = -Infinity;
	for (let lag = minLag; lag <= maxLag; lag += 0.05) {
		const score =
			autocorrelation(envelope, lag) +
			0.5 * autocorrelation(envelope, lag * 2) +
			0.25 * autocorrelation(envelope, lag * 4);
		const bpm = (60 * frameRate) / lag;
		const weight = Math.exp(-0.5 * (Math.log2(bpm / 115) / 1.5) ** 2);
		if (score * weight > bestScore) {
			bestScore = score * weight;
			bestLag = lag;
		}
	}
	return bestLag;
}

/** Widens onset peaks so fractional lags still line up with them. */
function blur(envelope: Float64Array): Float64Array {
	const kernel = [1, 2, 3, 4, 3, 2, 1];
	const out = new Float64Array(envelope.length);
	for (let i = 0; i < envelope.length; i++) {
		let sum = 0;
		for (let k = 0; k < kernel.length; k++) {
			const j = i + k - 3;
			if (j >= 0 && j < envelope.length) sum += envelope[j] * kernel[k];
		}
		out[i] = sum / 16;
	}
	return out;
}

export function detectBeats(channels: Float32Array[], sampleRate: number): BeatAnalysis {
	const mono = toMono(channels);
	const { envelope, low, high, frameRate } = onsetEnvelope(mono, sampleRate);
	let peak = 0;
	for (const value of envelope) peak = Math.max(peak, value);
	// Silence or steady tone: nothing rhythmic to mark.
	if (envelope.length < 8 || peak < 1) return { bpm: 0, beats: [], downbeats: [] };

	const period = estimatePeriod(blur(envelope), frameRate);
	const at = (position: number) => {
		const i = Math.round(position);
		// Allow a little timing slack around each grid point.
		let best = 0;
		for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < envelope.length) best = Math.max(best, envelope[k]);
		return best;
	};

	// Phase: the grid offset collecting the most onset energy.
	let bestPhase = 0;
	let bestScore = -Infinity;
	const steps = Math.max(1, Math.round(period));
	for (let s = 0; s < steps; s++) {
		const phase = (s / steps) * period;
		let score = 0;
		for (let t = phase; t < envelope.length; t += period) score += at(t);
		if (score > bestScore) {
			bestScore = score;
			bestPhase = phase;
		}
	}

	// Snap each grid beat to the strongest onset close by, so drift is followed.
	const frameTimes: number[] = [];
	const slack = Math.max(1, Math.round(period * 0.1));
	// The last couple of frames only see part of a hit, so stop before them.
	for (let t = bestPhase; t < envelope.length - slack - 2; t += period) {
		const centre = Math.round(t);
		let best = centre;
		for (let k = centre - slack; k <= centre + slack; k++) {
			if (k >= 0 && k < envelope.length && envelope[k] > envelope[best] * 1.0001) best = k;
		}
		frameTimes.push(Math.min(Math.max(best, 0), envelope.length - 1));
	}
	// Frame f's window starts at f * HOP; ONSET_OFFSET_FRAMES places the hit inside it.
	const toSeconds = (frame: number) => Math.max(0, (frame + ONSET_OFFSET_FRAMES) / frameRate);
	const beats = frameTimes.map((frame) => round(toSeconds(frame)));

	// Downbeats: of the four possible bar offsets, prefer the one that is
	// loudest on the bar line, carries the kick without the snare, and has the
	// snare/clap on beats 2 and 4 (the common backbeat). Ties go to the earliest.
	const strength = (curve: Float64Array, i: number) => (i < frameTimes.length ? curve[frameTimes[i]] : 0);
	let bestOffset = 0;
	let bestBar = -Infinity;
	for (let offset = 0; offset < 4; offset++) {
		let sum = 0;
		let bars = 0;
		for (let i = offset; i < frameTimes.length; i += 4) {
			sum +=
				strength(envelope, i) +
				strength(low, i) -
				strength(high, i) +
				0.5 * (strength(high, i + 1) + strength(high, i + 3) - strength(high, i + 2));
			bars++;
		}
		const score = bars ? sum / bars : -Infinity;
		if (score > bestBar + 1e-6) {
			bestBar = score;
			bestOffset = offset;
		}
	}
	const downbeats = beats.filter((_, i) => i % 4 === bestOffset);

	return { bpm: Math.round(((60 * frameRate) / period) * 10) / 10, beats, downbeats };
}

const round = (value: number) => Math.round(value * 1000) / 1000;
