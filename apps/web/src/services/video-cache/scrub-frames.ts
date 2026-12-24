import type { WrappedCanvas } from "mediabunny";

export interface GroupSource {
	/** The stretch around a time that can be decoded on its own. */
	groupAt(time: number): Promise<{ from: number; to: number } | null>;
	/** Small frames in order, each in a canvas of its own. */
	canvases(
		from: number,
		to: number,
	): AsyncGenerator<WrappedCanvas, void, unknown>;
	/** How many pixels one of those has. */
	pixels: number;
}

interface Group {
	from: number;
	to: number;
	isComplete: boolean;
}

/** Frames closer together than this aren't all kept. */
const MIN_FRAME_SECONDS = 1 / 30;
const TOLERANCE = 0.001;
/** About 160 MB of pictures for each video. */
const MAX_PIXELS = 40_000_000;

/**
 * Small copies of a video's frames around the playhead, for scrubbing. Videos
 * only decode forwards from their key frames, so going back a little means
 * decoding a lot. This does that once, and meanwhile gives the closest frame
 * there is.
 */
export class ScrubFrames {
	/** In the order they were decoded, so the oldest go first. */
	private frames: WrappedCanvas[] = [];
	private group: Group | null = null;
	private run = 0;
	private wanted = 0;
	private loading: Promise<void> = Promise.resolve();
	private onFrame: (() => void) | null = null;

	/** `onBetter` is called when there is a closer frame than the one given. */
	constructor(
		private readonly source: GroupSource,
		private readonly onBetter: () => void,
	) {}

	async read(time: number): Promise<WrappedCanvas | null> {
		this.wanted = time;
		const closest = this.closestTo(time);
		if (closest && isFrameAt(closest, time)) return closest;

		const { group } = this;
		const isLoaded = isIn(group, time) && (closest || !group.isComplete);
		if (!isLoaded) {
			const next = await this.source.groupAt(time);
			if (!next) return closest;
			this.load(next);
		}
		return this.closestTo(time) ?? (await this.firstFrame(time));
	}

	async close(): Promise<void> {
		this.run++;
		this.frames = [];
		this.group = null;
		await this.loading;
	}

	/** The last one before a time, out of the group that it is in. */
	private closestTo(time: number): WrappedCanvas | null {
		let closest: WrappedCanvas | null = null;
		for (const frame of this.frames) {
			if (frame.timestamp > time + TOLERANCE) continue;
			if (!closest || frame.timestamp > closest.timestamp) closest = frame;
		}
		if (!closest || isFrameAt(closest, time)) return closest;
		const { group } = this;
		const isSameGroup =
			isIn(group, time) && closest.timestamp >= group.from - TOLERANCE;
		return isSameGroup ? closest : null;
	}

	private async firstFrame(time: number): Promise<WrappedCanvas | null> {
		const arrived = new Promise<void>((resolve) => {
			this.onFrame = resolve;
		});
		await Promise.race([arrived, this.loading]);
		return this.closestTo(time);
	}

	private load({ from, to }: { from: number; to: number }): void {
		const run = ++this.run;
		const group: Group = { from, to, isComplete: false };
		this.group = group;
		const previous = this.loading;
		this.loading = (async () => {
			await previous;
			if (run !== this.run) return;
			let last: WrappedCanvas | null = null;
			// Leaving the loop also stops the decoder.
			for await (const frame of this.source.canvases(from, to)) {
				if (run !== this.run) return;
				const isTooClose =
					last !== null &&
					frame.timestamp < last.timestamp + MIN_FRAME_SECONDS - TOLERANCE;
				if (isTooClose) continue;
				last = frame;
				this.add(frame);
			}
			group.isComplete = true;
		})().catch((error) => {
			console.warn("Failed to read frames for scrubbing:", error);
			group.isComplete = true;
		});
	}

	private add(frame: WrappedCanvas): void {
		const isKnown = this.frames.some(
			({ timestamp }) => Math.abs(timestamp - frame.timestamp) < TOLERANCE,
		);
		if (!isKnown) {
			this.frames.push(frame);
			const most = Math.max(1, Math.floor(MAX_PIXELS / this.source.pixels));
			if (this.frames.length > most) this.frames.shift();
		}
		this.onFrame?.();
		this.onFrame = null;
		if (frame.timestamp <= this.wanted + TOLERANCE) this.onBetter();
	}
}

function isIn(group: Group | null, time: number): group is Group {
	return (
		group !== null &&
		time >= group.from - TOLERANCE &&
		time < group.to - TOLERANCE
	);
}

function isFrameAt({ timestamp, duration }: WrappedCanvas, time: number) {
	const shownFor = Math.max(duration, MIN_FRAME_SECONDS);
	return (
		time >= timestamp - TOLERANCE && time < timestamp + shownFor - TOLERANCE
	);
}
