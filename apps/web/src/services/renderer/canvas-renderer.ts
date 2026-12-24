import type { FrameRate } from "opencut-wasm";
import type { AnyBaseNode } from "./nodes/base-node";
import { createCanvasSurface } from "./canvas-utils";
import { buildFrameDescriptor } from "./compositor/frame-descriptor";
import type { FrameDescriptor } from "./compositor/types";
import { wasmCompositor } from "./compositor/wasm-compositor";
import { resolveRenderTree } from "./resolve";
import {
	measureSpanAsync,
	measureSpanSync,
	onRenderPerfFrameComplete,
} from "@/diagnostics/render-perf";

export type CanvasRendererParams = {
	width: number;
	height: number;
	fps: FrameRate;
};

let lastTurn: Promise<unknown> = Promise.resolve();

/**
 * The preview, exports and thumbnails share video frames and textures. One
 * that starts while another is still collecting them would mix them up.
 */
function inTurn<TResult>(task: () => Promise<TResult>): Promise<TResult> {
	const result = lastTurn.then(task);
	lastTurn = result.catch(() => {});
	return result;
}

export class CanvasRenderer {
	canvas: OffscreenCanvas;
	context: OffscreenCanvasRenderingContext2D;
	width: number;
	height: number;
	fps: FrameRate;

	constructor({ width, height, fps }: CanvasRendererParams) {
		this.width = width;
		this.height = height;
		this.fps = fps;

		const surface = createCanvasSurface({ width, height });
		this.canvas = surface.canvas;
		this.context = surface.context;
	}

	getOutputCanvas(): HTMLCanvasElement {
		wasmCompositor.ensureInitialized({
			width: this.width,
			height: this.height,
		});
		return wasmCompositor.getCanvas();
	}

	setSize({ width, height }: { width: number; height: number }) {
		this.width = width;
		this.height = height;

		const surface = createCanvasSurface({ width, height });
		this.canvas = surface.canvas;
		this.context = surface.context;
	}

	async render({
		node,
		time,
		isScrubbing = false,
		onDrawn,
	}: {
		node: AnyBaseNode;
		time: number;
		/** Rather a small frame that is close than waiting for the exact one. */
		isScrubbing?: boolean;
		/** The moment to read the output canvas, before anything else draws on it. */
		onDrawn?: () => void;
	}) {
		await inTurn(async () => {
			this.draw(
				await this.prepare({ node, time, isScrubbing, transparent: false }),
			);
			onDrawn?.();
		});
	}

	/**
	 * Draws a frame twice, because the output canvas can't hold transparency:
	 * as grey, white where it is solid and black where it is see-through, and
	 * then in colour, on black. Colour goes last as that is what the preview
	 * keeps showing.
	 */
	async renderWithOpacity({
		node,
		time,
		onOpacityDrawn,
		onColorDrawn,
	}: {
		node: AnyBaseNode;
		time: number;
		onOpacityDrawn: () => void;
		onColorDrawn: () => void;
	}): Promise<void> {
		await inTurn(async () => {
			const frame = await this.prepare({ node, time, transparent: true });
			this.draw({
				...frame,
				items: [
					...frame.items,
					{
						type: "sceneEffect",
						effectPassGroups: [[{ shader: "alpha-view", uniforms: {} }]],
					},
				],
			});
			onOpacityDrawn();
			this.draw(frame);
			onColorDrawn();
		});
	}

	private async prepare({
		node,
		time,
		isScrubbing = false,
		transparent,
	}: {
		node: AnyBaseNode;
		time: number;
		isScrubbing?: boolean;
		transparent: boolean;
	}): Promise<FrameDescriptor> {
		await measureSpanAsync({
			name: "resolve",
			fn: () => resolveRenderTree({ node, renderer: this, time, isScrubbing }),
		});
		const { frame, textures } = await measureSpanAsync({
			name: "buildFrame",
			fn: () => buildFrameDescriptor({ node, renderer: this, transparent }),
		});
		wasmCompositor.ensureInitialized({
			width: this.width,
			height: this.height,
		});
		measureSpanSync({
			name: "syncTextures",
			fn: () => wasmCompositor.syncTextures(textures),
		});
		return frame;
	}

	private draw(frame: FrameDescriptor): void {
		measureSpanSync({
			name: "renderFrame",
			fn: () => wasmCompositor.render(frame),
		});
	}

	async renderToCanvas({
		node,
		time,
		targetCanvas,
	}: {
		node: AnyBaseNode;
		time: number;
		targetCanvas: HTMLCanvasElement;
	}) {
		const ctx = targetCanvas.getContext("2d");
		if (!ctx) {
			throw new Error("Failed to get target canvas context");
		}

		await this.render({
			node,
			time,
			onDrawn: () =>
				measureSpanSync({
					name: "drawImage",
					fn: () =>
						ctx.drawImage(
							wasmCompositor.getCanvas(),
							0,
							0,
							targetCanvas.width,
							targetCanvas.height,
						),
				}),
		});
		onRenderPerfFrameComplete();
	}
}
