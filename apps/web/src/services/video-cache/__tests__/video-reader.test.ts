import { describe, expect, test } from "bun:test";
import type { WrappedCanvas } from "mediabunny";
import { getCanvasVersion } from "../canvas-version";
import { VideoReader } from "../video-reader";

/** Draws "frames" into three canvases in turn, like the real thing. */
function createVideo(times: number[], duration = 0.1) {
	const pool = [{ shows: -1 }, { shows: -1 }, { shows: -1 }];
	let used = 0;
	const jumps: number[] = [];
	return {
		jumps,
		async *canvases(start: number) {
			jumps.push(start);
			let index = times.findLastIndex((time) => time <= start);
			for (index = Math.max(0, index); index < times.length; index++) {
				await Promise.resolve();
				const canvas = pool[used++ % 3];
				canvas.shows = times[index];
				yield {
					canvas,
					timestamp: times[index],
					duration,
				} as unknown as WrappedCanvas;
			}
		},
	};
}
const shows = (frame: WrappedCanvas | null) =>
	(frame?.canvas as unknown as { shows: number } | undefined)?.shows;
const tenths = Array.from({ length: 60 }, (_, i) => i / 10);
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("VideoReader", () => {
	test("gives the right frame at any step, also after reading ahead", async () => {
		for (const step of [1, 2, 3, 4, 7]) {
			const video = createVideo(tenths);
			const reader = new VideoReader(video);
			const versions = new Set<number>();
			let reads = 0;
			for (let i = 0; i < 60; i += step, reads++) {
				const frame = await reader.read(i / 10);
				await settle();
				expect(shows(frame)).toBe(i / 10);
				versions.add(getCanvasVersion(frame!.canvas));
			}
			// The canvas can be the same one, but never passes for the same picture.
			expect(versions.size).toBe(reads);
			expect(video.jumps).toEqual([0]);
		}
	});

	test("jumps back, and far ahead, and otherwise reads on", async () => {
		const video = createVideo(tenths);
		const reader = new VideoReader(video);
		for (const time of [1, 1.55, 0.3, 5, 5.05]) {
			expect(shows(await reader.read(time))).toBeCloseTo(
				Math.floor(time * 10 + 1e-6) / 10,
			);
		}
		expect(video.jumps).toEqual([1, 0.3, 5]);
	});

	test("holds a frame through a gap, before the start and past the end", async () => {
		const video = createVideo([0.5, 0.6, 1.4]);
		const reader = new VideoReader(video);
		const seen: Array<number | undefined> = [];
		for (const time of [0, 0.2, 0.5, 0.6, 0.9, 1.3, 1.4, 2, 3]) {
			seen.push(shows(await reader.read(time)));
		}
		expect(seen).toEqual([0.5, 0.5, 0.5, 0.6, 0.6, 0.6, 1.4, 1.4, 1.4]);
		expect(video.jumps).toEqual([0]);
	});

	test("isn't thrown off by times rounded to a millisecond", async () => {
		const times = Array.from({ length: 30 }, (_, i) => Math.round(i * 33.333) / 1000);
		const reader = new VideoReader(createVideo(times, 0.033));
		for (let i = 0; i < 30; i++) {
			expect(shows(await reader.read(i / 30))).toBe(times[i]);
		}
	});
});
