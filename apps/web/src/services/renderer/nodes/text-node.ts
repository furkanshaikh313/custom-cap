import { BaseNode } from "./base-node";
import type { TextElement } from "@/timeline";
import type { EffectPass } from "@/effects/types";
import type { BlendMode, Transform } from "@/rendering";
import {
	drawMeasuredTextLayout,
	strokeMeasuredTextLayout,
} from "@/text/primitives";
import { resolveTextOutlineShadow } from "@/text/outline-shadow";
import type { LayerDepth, PlacedTransform } from "@/scene3d/projection";
import type { MeasuredTextElement } from "@/text/measure-element";

export type TextNodeParams = TextElement & {
	transform: Transform;
	opacity: number;
	blendMode?: BlendMode;
	canvasCenter: { x: number; y: number };
	canvasHeight: number;
	textBaseline?: CanvasTextBaseline;
	worldTransformAt?: (time: number) => Transform;
	depthAt: (localTime: number) => LayerDepth;
	isFixedToScreen: boolean;
	motionBlur?: number;
};

export interface ResolvedTextNodeState {
	transform: PlacedTransform;
	opacity: number;
	textColor: string;
	backgroundColor: string;
	effectPasses: EffectPass[][];
	/** Poses to average for motion blur. Null when off or when the layer is still. */
	motion: PlacedTransform[] | null;
	measuredText: MeasuredTextElement;
}

export class TextNode extends BaseNode<TextNodeParams, ResolvedTextNodeState> {}

export function renderTextToContext({
	node,
	ctx,
	origin,
	scale,
}: {
	node: TextNode;
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	/** Draws the text upright on a canvas of its own, for text seen in depth. */
	origin?: { x: number; y: number };
	scale?: number;
}): void {
	const resolved = node.resolved;
	if (!resolved) {
		return;
	}

	const { transform } = resolved;
	const baseline = node.params.textBaseline ?? "middle";

	ctx.save();
	if (origin) {
		ctx.translate(origin.x, origin.y);
		ctx.scale(scale ?? 1, scale ?? 1);
	} else {
		ctx.translate(
			transform.position.x + node.params.canvasCenter.x,
			transform.position.y + node.params.canvasCenter.y,
		);
		ctx.scale(transform.scaleX, transform.scaleY);
		if (transform.rotate) {
			ctx.rotate((transform.rotate * Math.PI) / 180);
		}
	}

	const { stroke, shadow } = resolveTextOutlineShadow({
		params: node.params.params,
		scaledFontSize: resolved.measuredText.scaledFontSize,
	});
	const drawFill = () =>
		drawMeasuredTextLayout({
			ctx,
			layout: resolved.measuredText,
			textColor: resolved.textColor,
			background: resolved.measuredText.resolvedBackground,
			backgroundColor: resolved.backgroundColor,
			textBaseline: baseline,
		});
	const drawStroke = () => {
		if (!stroke) return;
		strokeMeasuredTextLayout({
			ctx,
			layout: resolved.measuredText,
			strokeColor: stroke.color,
			// Half the stroke is hidden under the fill, so double it to get the visible width.
			strokeWidth: stroke.width * 2,
			textBaseline: baseline,
		});
	};

	if (shadow) {
		// The shadow is cast by the outline when there is one, else by the fill.
		ctx.save();
		ctx.shadowColor = shadow.color;
		ctx.shadowBlur = shadow.blur;
		ctx.shadowOffsetX = shadow.offsetX;
		ctx.shadowOffsetY = shadow.offsetY;
		if (stroke) drawStroke();
		else drawFill();
		ctx.restore();
		if (stroke) drawFill();
	} else {
		drawStroke();
		drawFill();
	}

	ctx.restore();
}
