import {
	Input,
	ALL_FORMATS,
	BlobSource,
	CanvasSink,
	type WrappedCanvas,
} from "mediabunny";
import { VideoReader } from "./video-reader";

interface PooledReader {
	reader: Promise<VideoReader>;
	/** Null until the video is open. */
	opened: VideoReader | null;
	input: Input;
	/** The render that used it last, and when that was. */
	pass: object | null;
	usedAt: number;
	/** What that render asked for, and got. */
	time: number;
	frame: Promise<WrappedCanvas | null> | null;
}

/** An extra reader keeps a decoder open, so it goes when it isn't used. */
const MAX_IDLE_MS = 10_000;

export class VideoCache {
	private readers = new Map<string, PooledReader[]>();

	/**
	 * The frame of a video at a time. One render can ask for several times of
	 * the same video, when it is in more than one clip. Those each get a reader
	 * of their own, so their frames don't get in each other's way.
	 */
	async getFrameAt({
		mediaId,
		file,
		time,
		pass,
	}: {
		mediaId: string;
		file: File;
		time: number;
		/** The render this is for. Frames stay intact until the next one. */
		pass: object;
	}): Promise<WrappedCanvas | null> {
		// A blurred background shows the same frame as its clip.
		const same = this.readers
			.get(mediaId)
			?.find((pooled) => pooled.pass === pass && pooled.time === time);
		if (same?.frame) return same.frame;

		const pooled = this.claimReader({ mediaId, file, time, pass });
		pooled.time = time;
		pooled.frame = pooled.reader.then((reader) => reader.read(time));
		return pooled.frame;
	}

	private claimReader({
		mediaId,
		file,
		time,
		pass,
	}: {
		mediaId: string;
		file: File;
		time: number;
		pass: object;
	}): PooledReader {
		const now = performance.now();
		const all = (this.readers.get(mediaId) ?? []).filter((pooled, index) => {
			const isIdle =
				index > 0 && pooled.pass !== pass && now - pooled.usedAt > MAX_IDLE_MS;
			if (isIdle) this.close(pooled);
			return !isIdle;
		});
		this.readers.set(mediaId, all);

		let best: PooledReader | null = null;
		let bestDistance = Infinity;
		for (const pooled of all) {
			if (pooled.pass === pass) continue;
			const distance = pooled.opened?.distanceTo(time) ?? Infinity;
			if (!best || distance < bestDistance) {
				best = pooled;
				bestDistance = distance;
			}
		}
		if (!best) {
			best = this.openReader({ mediaId, file });
			all.push(best);
		}
		best.pass = pass;
		best.usedAt = now;
		return best;
	}

	private openReader({
		mediaId,
		file,
	}: {
		mediaId: string;
		file: File;
	}): PooledReader {
		const input = new Input({
			source: new BlobSource(file),
			formats: ALL_FORMATS,
		});
		const pooled: PooledReader = {
			reader: openVideo(input),
			opened: null,
			input,
			pass: null,
			usedAt: 0,
			time: 0,
			frame: null,
		};
		pooled.reader.then(
			(reader) => {
				pooled.opened = reader;
			},
			(error) => {
				console.error(`Failed to open video ${mediaId}:`, error);
				input.dispose();
				// Try again next time.
				const others = this.readers.get(mediaId);
				if (others) {
					this.readers.set(
						mediaId,
						others.filter((other) => other !== pooled),
					);
				}
			},
		);
		return pooled;
	}

	private close({ reader, input }: PooledReader): void {
		reader
			.then((opened) => opened.close())
			.catch(() => {})
			.finally(() => input.dispose());
	}

	clearVideo({ mediaId }: { mediaId: string }): void {
		for (const pooled of this.readers.get(mediaId) ?? []) this.close(pooled);
		this.readers.delete(mediaId);
	}

	clearAll(): void {
		for (const mediaId of [...this.readers.keys()]) {
			this.clearVideo({ mediaId });
		}
	}
}

async function openVideo(input: Input): Promise<VideoReader> {
	const videoTrack = await input.getPrimaryVideoTrack();
	if (!videoTrack) {
		throw new Error("No video track found");
	}
	if (!(await videoTrack.canDecode())) {
		throw new Error("Video codec not supported for decoding");
	}
	// One canvas in use, one read ahead, one to spare.
	return new VideoReader(
		new CanvasSink(videoTrack, { poolSize: 3, fit: "contain" }),
	);
}

export const videoCache = new VideoCache();
