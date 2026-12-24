/** The parts of an AudioBuffer this needs, so that it can be tested without one. */
interface Samples {
	length: number;
	sampleRate: number;
	numberOfChannels: number;
	getChannelData(channel: number): Float32Array<ArrayBuffer>;
	copyToChannel(source: Float32Array<ArrayBuffer>, channel: number, at?: number): void;
}

interface Piece<T extends Samples> {
	buffer: T;
	/** Seconds into the file. */
	timestamp: number;
}

/** Files can round their times to a millisecond. More than this is a real gap. */
const MAX_ROUNDING_SECONDS = 0.01;

/**
 * Joins the short pieces a decoder gives (often 20 ms) into longer ones. Every
 * seam between scheduled sounds can click, and the pieces' times are rounded,
 * so pieces that belong together are put next to each other sample by sample.
 * The first one is short, to start playing soon.
 */
export async function* joinAudio<T extends Samples>({
	pieces,
	from,
	firstSeconds,
	seconds,
	createBuffer,
}: {
	pieces: AsyncIterable<Piece<T>>;
	/** Seconds into the file. What ends before this is left out. */
	from: number;
	firstSeconds: number;
	seconds: number;
	createBuffer: (options: {
		numberOfChannels: number;
		length: number;
		sampleRate: number;
	}) => T;
}): AsyncGenerator<Piece<T>, void, unknown> {
	let parts: T[] = [];
	let start = 0;
	let length = 0;
	let target = firstSeconds;

	const join = (): Piece<T> => {
		const [first] = parts;
		if (parts.length === 1) return { buffer: first, timestamp: start };
		const joined = createBuffer({
			numberOfChannels: first.numberOfChannels,
			length,
			sampleRate: first.sampleRate,
		});
		let at = 0;
		for (const part of parts) {
			for (let channel = 0; channel < part.numberOfChannels; channel++) {
				joined.copyToChannel(part.getChannelData(channel), channel, at);
			}
			at += part.length;
		}
		return { buffer: joined, timestamp: start };
	};

	for await (const { buffer, timestamp } of pieces) {
		if (timestamp + buffer.length / buffer.sampleRate <= from) continue;
		const [first] = parts;
		const end = first ? start + length / first.sampleRate : timestamp;
		const isNext =
			!first ||
			(first.sampleRate === buffer.sampleRate &&
				first.numberOfChannels === buffer.numberOfChannels &&
				Math.abs(timestamp - end) <= MAX_ROUNDING_SECONDS);
		const isLongEnough = !!first && length / first.sampleRate >= target;
		if (first && (!isNext || isLongEnough)) {
			yield join();
			target = seconds;
			// Carries on exactly where the last one ended, whatever the file says.
			start = isNext ? end : timestamp;
			parts = [];
			length = 0;
		} else if (!first) {
			start = timestamp;
		}
		parts.push(buffer);
		length += buffer.length;
	}
	if (parts.length > 0) yield join();
}

/**
 * When to start a piece, and which part of it to play: only what is between
 * `from` and `to` on the timeline, and not what should have been heard already.
 * Times are in seconds. Null when there is nothing left of it.
 */
export function placeAudio({
	start,
	duration,
	rate,
	from,
	to,
	now,
}: {
	/** Where the piece starts on the timeline. */
	start: number;
	/** Of the piece at normal speed. */
	duration: number;
	rate: number;
	from: number;
	to: number;
	/** The timeline's time right now. */
	now: number;
}): { at: number; offset: number; duration: number } | null {
	const at = Math.max(start, from, now);
	const end = Math.min(start + duration / rate, to);
	if (end <= at) return null;
	return { at, offset: (at - start) * rate, duration: (end - at) * rate };
}

/**
 * Moves the start and the end to whole samples of the output. Two pieces that
 * meet then share the same sample, where rounding each its own way would leave
 * one out or play one twice, which ticks.
 */
export function snapToSamples({
	at,
	offset,
	duration,
	rate,
	sampleRate,
}: {
	/** The output's time to start, in seconds. */
	at: number;
	offset: number;
	duration: number;
	rate: number;
	sampleRate: number;
}): { at: number; offset: number; duration: number } {
	const startSample = Math.round(at * sampleRate);
	const endSample = Math.round((at + duration / rate) * sampleRate);
	const start = startSample / sampleRate;
	// A bit less than the last sample, so that rounding can't add another.
	const samples = Math.max(0, endSample - startSample - 0.1);
	return {
		at: start,
		offset: Math.max(0, offset + (start - at) * rate),
		duration: (samples / sampleRate) * rate,
	};
}
