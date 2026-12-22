import type { WrappedCanvas } from "mediabunny";
import { markCanvasChanged } from "./canvas-version";

interface FrameSource {
	/** Frames in order, from the one on screen at `start`. */
	canvases(start: number): AsyncGenerator<WrappedCanvas, void, unknown>;
}

/** Further ahead than this, jumping there beats decoding everything between. */
const MAX_READ_AHEAD = 2;
/** Some files round their times to a millisecond, which can be a bit late. */
const TOLERANCE = 0.001;

/**
 * Reads the frames of one video at one place at a time. Moving forward decodes
 * on from there. The frame it gives out stays intact until the next `read`.
 */
export class VideoReader {
	private frames: AsyncGenerator<WrappedCanvas, void, unknown> | null = null;
	private current: WrappedCanvas | null = null;
	/** The first moment `current` is right for. */
	private currentFrom = 0;
	private next: WrappedCanvas | null = null;
	private hasEnded = false;
	private fetching: Promise<void> | null = null;

	constructor(private readonly source: FrameSource) {}

	/** How far it has to read on to get to a time. Infinite when it has to jump. */
	distanceTo(time: number): number {
		if (!this.current || time + TOLERANCE < this.currentFrom) return Infinity;
		const distance = Math.max(0, time - this.current.timestamp);
		return distance > MAX_READ_AHEAD ? Infinity : distance;
	}

	async read(time: number): Promise<WrappedCanvas | null> {
		if (this.distanceTo(time) === Infinity) await this.jumpTo(time);

		while (!this.isCurrentAt(time)) {
			const next = await this.fetchNext();
			if (!next || next.timestamp > time + TOLERANCE) break;
			this.show(next, next.timestamp);
		}
		// Have the one after ready for when it is asked for.
		void this.fetchNext();
		return this.current;
	}

	async close(): Promise<void> {
		await this.fetching;
		await this.frames?.return();
		this.frames = null;
	}

	private isCurrentAt(time: number): boolean {
		const { current } = this;
		return (
			current !== null &&
			time + TOLERANCE < current.timestamp + current.duration
		);
	}

	private async jumpTo(time: number): Promise<void> {
		await this.close();
		this.next = null;
		this.hasEnded = false;
		this.frames = this.source.canvases(time);
		const first = await this.fetchNext();
		// Past the last frame there is nothing. Keep showing what there was.
		if (first) this.show(first, Math.min(time, first.timestamp));
	}

	private show(frame: WrappedCanvas, from: number): void {
		this.current = frame;
		this.currentFrom = from;
		this.next = null;
	}

	/** Reads one frame ahead, if there isn't one already. */
	private async fetchNext(): Promise<WrappedCanvas | null> {
		if (!this.fetching) this.startFetching();
		await this.fetching;
		return this.next;
	}

	private startFetching(): void {
		if (this.next || this.hasEnded || !this.frames) return;
		this.fetching = this.frames
			.next()
			.then(({ value }) => {
				if (value) {
					markCanvasChanged(value.canvas);
					this.next = value;
				} else {
					this.hasEnded = true;
				}
			})
			.catch((error) => {
				console.warn("Failed to read a video frame:", error);
				this.hasEnded = true;
			})
			.finally(() => {
				this.fetching = null;
			});
	}
}
