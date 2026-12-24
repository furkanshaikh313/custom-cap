import { describe, expect, test } from "bun:test";
import { joinAudio, placeAudio, snapToSamples } from "../audio-joining";

const RATE = 1000;

class Sound {
	readonly sampleRate = RATE;
	readonly numberOfChannels = 1;
	private readonly samples: Float32Array<ArrayBuffer>;
	constructor(samples: ArrayLike<number>) {
		this.samples = new Float32Array(samples);
	}
	get length() {
		return this.samples.length;
	}
	getChannelData() {
		return this.samples;
	}
	copyToChannel(source: Float32Array<ArrayBuffer>, _channel: number, at = 0) {
		this.samples.set(source, at);
	}
}

/** A rising count in pieces of 20 samples, with times that can be a bit off. */
async function* count(times: number[]) {
	for (const [index, timestamp] of times.entries()) {
		yield {
			buffer: new Sound(Array.from({ length: 20 }, (_, i) => index * 20 + i)),
			timestamp,
		};
	}
}

async function joinAll(times: number[], from = 0) {
	const joined = [];
	for await (const { buffer, timestamp } of joinAudio<Sound>({
		pieces: count(times),
		from,
		firstSeconds: 0.04,
		seconds: 0.1,
		createBuffer: ({ length }) => new Sound(new Float32Array(length)),
	})) {
		joined.push({ timestamp, samples: [...buffer.getChannelData()] });
	}
	return joined;
}

describe("joinAudio", () => {
	test("puts pieces with rounded times together without gaps", async () => {
		const times = Array.from({ length: 12 }, (_, i) => i * 0.02 + (i % 3) * 0.001);
		const joined = await joinAll(times);
		expect(joined.map(({ samples }) => samples.length)).toEqual([40, 100, 100]);
		expect(joined.flatMap(({ samples }) => samples)).toEqual(
			Array.from({ length: 240 }, (_, i) => i),
		);
		let end = 0;
		for (const { timestamp, samples } of joined) {
			expect(timestamp).toBeCloseTo(end, 9);
			end = timestamp + samples.length / RATE;
		}
	});

	test("keeps real gaps", async () => {
		const joined = await joinAll([0, 0.02, 0.5, 0.52]);
		expect(joined.map(({ timestamp }) => timestamp)).toEqual([0, 0.5]);
	});

	test("leaves out what the decoder needed to get going", async () => {
		const joined = await joinAll([0, 0.02, 0.04, 0.06], 0.045);
		expect(joined.map(({ timestamp }) => timestamp)).toEqual([0.04]);
	});

	test("gives nothing for nothing", async () => {
		expect(await joinAll([])).toEqual([]);
	});
});

describe("placeAudio", () => {
	const place = (options: Partial<Parameters<typeof placeAudio>[0]>) =>
		placeAudio({ start: 5, duration: 1, rate: 1, from: 0, to: 100, now: 0, ...options });

	test("plays all of what is ahead", () => {
		expect(place({})).toEqual({ at: 5, offset: 0, duration: 1 });
	});

	test("cuts exactly at the ends of the clip", () => {
		expect(place({ from: 5.25, to: 5.75 })).toEqual({ at: 5.25, offset: 0.25, duration: 0.5 });
	});

	test("skips what should have been heard already", () => {
		expect(place({ now: 5.5 })).toEqual({ at: 5.5, offset: 0.5, duration: 0.5 });
		expect(place({ now: 6 })).toBeNull();
	});

	test("counts in the file's time when sped up", () => {
		expect(place({ rate: 2, now: 5.25 })).toEqual({ at: 5.25, offset: 0.5, duration: 0.5 });
	});
});

describe("snapToSamples", () => {
	test("pieces that meet share every sample once", () => {
		const sampleRate = 48_000;
		let at = 1.00001;
		let next = Math.round(at * sampleRate);
		for (const [seconds, rate] of [[0.1045, 1], [1.0188, 1], [0.8322, 1.5], [0.33333, 0.5]]) {
			const snapped = snapToSamples({ at, offset: 0.2, duration: seconds, rate, sampleRate });
			const start = snapped.at * sampleRate;
			expect(start).toBeCloseTo(next, 6);
			// It moves by less than a sample, and the sound moves along.
			expect(snapped.offset - 0.2).toBeCloseTo((snapped.at - at) * rate, 9);
			next = Math.ceil(start + (snapped.duration / rate) * sampleRate - 1e-6);
			at += seconds / rate;
		}
	});
});
