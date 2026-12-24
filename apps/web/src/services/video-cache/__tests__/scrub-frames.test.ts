import { describe, expect, test } from "bun:test";
import type { WrappedCanvas } from "mediabunny";
import { ScrubFrames } from "../scrub-frames";

/** Ten seconds at 10 fps, with a key frame every two seconds. */
function createVideo({ pixels = 1, fps = 10 } = {}) {
	const loads: number[] = [];
	let decoded = 0;
	return {
		loads,
		pixels,
		get decoded() {
			return decoded;
		},
		async groupAt(time: number) {
			if (time >= 10) return null;
			const from = Math.floor(time / 2 + 1e-6) * 2;
			return { from, to: from + 2 };
		},
		async *canvases(from: number, to: number) {
			loads.push(from);
			for (let i = Math.round(from * fps); i < Math.round(to * fps); i++) {
				await new Promise((resolve) => setTimeout(resolve));
				decoded++;
				yield {
					canvas: {},
					timestamp: i / fps,
					duration: 1 / fps,
				} as unknown as WrappedCanvas;
			}
		},
	};
}
const wait = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

describe("ScrubFrames", () => {
	test("gives something at once, and the exact frame soon after", async () => {
		const video = createVideo();
		let better = 0;
		const scrub = new ScrubFrames(video, () => better++);
		expect((await scrub.read(3.5))?.timestamp).toBe(2);
		expect(video.decoded).toBe(1);
		await wait(400);
		expect(better).toBe(16);
		expect((await scrub.read(3.5))?.timestamp).toBe(3.5);
	});

	test("going back and forth decodes nothing again", async () => {
		const video = createVideo();
		const scrub = new ScrubFrames(video, () => {});
		await scrub.read(3);
		await wait(400);
		for (const time of [3.9, 3.1, 2, 2.75, 3.4]) {
			expect((await scrub.read(time))?.timestamp).toBeCloseTo(
				Math.floor(time * 10 + 1e-6) / 10,
			);
		}
		expect(video.loads).toEqual([2]);
	});

	test("stops decoding a stretch that was left", async () => {
		const video = createVideo();
		const scrub = new ScrubFrames(video, () => {});
		await scrub.read(1);
		expect((await scrub.read(9))?.timestamp).toBe(8);
		await wait(400);
		expect(video.decoded).toBeLessThan(25);
		// Never a frame from somewhere else while the right ones are missing.
		expect((await scrub.read(5))?.timestamp).toBe(4);
	});

	test("keeps no more than fits, and reads again what is gone", async () => {
		const video = createVideo({ pixels: 4_000_000 });
		const scrub = new ScrubFrames(video, () => {});
		await scrub.read(1.9);
		await wait(400);
		expect((await scrub.read(1.9))?.timestamp).toBe(1.9);
		expect((await scrub.read(0))?.timestamp).toBe(0);
		expect(video.loads).toEqual([0, 0]);
	});

	test("skips frames of fast videos", async () => {
		const video = createVideo({ fps: 60 });
		const scrub = new ScrubFrames(video, () => {});
		await scrub.read(0);
		await wait(2300);
		expect((await scrub.read(1 / 60))?.timestamp).toBe(0);
		expect((await scrub.read(2 / 60))?.timestamp).toBeCloseTo(2 / 60);
	});

	test("past the end there is nothing new", async () => {
		const scrub = new ScrubFrames(createVideo(), () => {});
		expect(await scrub.read(12)).toBeNull();
	});
});
