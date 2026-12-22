import { applyAlpha, frameFileName, scaleToShortSide } from "@/export/image";
import { GifEncoder, gifDelay } from "@/export/gif/encoder";
import { frameRateToFloat } from "@/fps/utils";
import { ZipWriter } from "@/utils/zip";
import { TICKS_PER_SECOND } from "@/wasm";
import type { FrameRate } from "opencut-wasm";
import { CanvasRenderer } from "./canvas-renderer";
import type { RootNode } from "./nodes/root-node";

export interface ImageOutput {
	width: number;
	height: number;
	fps: FrameRate;
	shortSide?: number;
	/** The scene has to be built without a background for this to show. */
	transparent?: boolean;
}

/** Draws frames as pictures, at any size, with or without see-through parts. */
export class FrameReader {
	readonly width: number;
	readonly height: number;
	private readonly renderer: CanvasRenderer;
	private readonly transparent: boolean;
	private readonly canvas: OffscreenCanvas;
	private readonly context: OffscreenCanvasRenderingContext2D;

	constructor({ width, height, fps, shortSide, transparent }: ImageOutput) {
		this.renderer = new CanvasRenderer({ width, height, fps });
		this.transparent = transparent ?? false;
		const size = scaleToShortSide({ width, height, shortSide });
		this.width = size.width;
		this.height = size.height;
		this.canvas = new OffscreenCanvas(size.width, size.height);
		const context = this.canvas.getContext("2d", { willReadFrequently: true });
		if (!context) throw new Error("Failed to get a canvas to draw on");
		context.imageSmoothingQuality = "high";
		this.context = context;
	}

	async read({
		node,
		time,
	}: {
		node: RootNode;
		time: number;
	}): Promise<ImageData> {
		const { renderer } = this;
		return new Promise((resolve, reject) => {
			if (!this.transparent) {
				renderer
					.render({ node, time, onDrawn: () => resolve(this.copyOutput()) })
					.catch(reject);
				return;
			}
			let alpha: Uint8ClampedArray;
			renderer
				.renderWithOpacity({
					node,
					time,
					onOpacityDrawn: () => {
						alpha = this.copyOutput().data;
					},
					onColorDrawn: () => {
						const picture = this.copyOutput();
						applyAlpha({ color: picture.data, alpha });
						resolve(picture);
					},
				})
				.catch(reject);
		});
	}

	async readPng(params: { node: RootNode; time: number }): Promise<Blob> {
		const picture = await this.read(params);
		this.context.putImageData(picture, 0, 0);
		return this.canvas.convertToBlob({ type: "image/png" });
	}

	private copyOutput(): ImageData {
		const { width, height } = this;
		this.context.drawImage(this.renderer.getOutputCanvas(), 0, 0, width, height);
		return this.context.getImageData(0, 0, width, height);
	}
}

interface ImageExportParams extends ImageOutput {
	node: RootNode;
	onProgress: (progress: number) => void;
	isCancelled: () => boolean;
}

/** Null when cancelled. */
export async function exportGif({
	loop,
	...params
}: ImageExportParams & { loop?: boolean }): Promise<Blob | null> {
	const reader = new FrameReader(params);
	const fps = frameRateToFloat(params.fps);
	const encoder = new GifEncoder({
		width: reader.width,
		height: reader.height,
		transparent: params.transparent,
		loop,
	});
	const isDone = await forEachFrame(params, async ({ time, index }) => {
		const { data } = await reader.read({ node: params.node, time });
		encoder.addFrame({ rgba: data, delay: gifDelay({ frame: index, fps }) });
	});
	return isDone ? encoder.finish() : null;
}

/** Every frame as a PNG, in one zip. Null when cancelled. */
export async function exportPngSequence(
	params: ImageExportParams,
): Promise<Blob | null> {
	const reader = new FrameReader(params);
	const zip = new ZipWriter();
	const isDone = await forEachFrame(params, async ({ time, index, count }) => {
		const data = await reader.readPng({ node: params.node, time });
		await zip.add({ name: frameFileName({ index, count }), data });
	});
	return isDone ? zip.finish() : null;
}

/**
 * Lets clicks and the progress bar through between frames. A timer would do,
 * but browsers hold those back for a second when the tab is in the background.
 */
function letPageUpdate(): Promise<void> {
	return new Promise((resolve) => {
		const { port1, port2 } = new MessageChannel();
		port1.onmessage = () => {
			port1.close();
			resolve();
		};
		port2.postMessage(null);
	});
}

async function forEachFrame(
	{ node, fps, onProgress, isCancelled }: ImageExportParams,
	visit: (frame: {
		time: number;
		index: number;
		count: number;
	}) => Promise<void>,
): Promise<boolean> {
	const ticksPerFrame = (TICKS_PER_SECOND * fps.denominator) / fps.numerator;
	const count = Math.max(1, Math.floor(node.duration / ticksPerFrame + 1e-6));
	for (let index = 0; index < count; index++) {
		if (isCancelled()) return false;
		await visit({ time: Math.round(index * ticksPerFrame), index, count });
		onProgress((index + 1) / count);
		await letPageUpdate();
	}
	return true;
}
