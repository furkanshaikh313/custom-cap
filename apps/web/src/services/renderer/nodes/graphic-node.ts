import { createCanvasSurface } from "../canvas-utils";
import {
	getGraphicDefinition,
	getGraphicSize,
	registerDefaultGraphics,
} from "@/graphics";
import type { ParamValues } from "@/params";
import {
	VisualNode,
	type ResolvedVisualNodeState,
	type VisualNodeParams,
} from "./visual-node";

export interface GraphicNodeParams extends VisualNodeParams {
	definitionId: string;
	params: ParamValues;
}

export interface ResolvedGraphicNodeState extends ResolvedVisualNodeState {
	resolvedParams: ParamValues;
}

const MAX_SOURCE_SIZE = 4096;

export class GraphicNode extends VisualNode<
	GraphicNodeParams,
	ResolvedGraphicNodeState
> {
	private cachedKey: string | null = null;
	private cachedSource: OffscreenCanvas | null = null;

	constructor(params: GraphicNodeParams) {
		super(params);
		registerDefaultGraphics();
	}

	getSource({
		resolvedParams,
		pixelsPerUnit,
	}: {
		resolvedParams: ParamValues;
		/** How large the shape is drawn on the canvas. */
		pixelsPerUnit: number;
	}): OffscreenCanvas {
		const definition = getGraphicDefinition({
			definitionId: this.params.definitionId,
		});
		const { width, height } = getGraphicSize({
			definitionId: this.params.definitionId,
			params: resolvedParams,
		});
		// Steps of two, so a shape that grows isn't redrawn on every frame.
		const wanted = 2 ** Math.ceil(Math.log2(Math.max(1, pixelsPerUnit)));
		const scale = Math.min(wanted, MAX_SOURCE_SIZE / Math.max(width, height));
		const cacheKey = JSON.stringify({
			scale,
			definitionId: this.params.definitionId,
			params: resolvedParams,
		});
		if (this.cachedSource && this.cachedKey === cacheKey) {
			return this.cachedSource;
		}

		const { canvas, context } = createCanvasSurface({
			width: Math.max(1, Math.round(width * scale)),
			height: Math.max(1, Math.round(height * scale)),
		});
		context.scale(canvas.width / width, canvas.height / height);

		definition.render({
			ctx: context,
			params: resolvedParams,
			width,
			height,
		});

		this.cachedKey = cacheKey;
		this.cachedSource = canvas;
		return canvas;
	}
}
