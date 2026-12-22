import { BaseNode } from "./base-node";
import type { TextElement } from "@/timeline";
import type { EffectPass } from "@/effects/types";
import type { BlendMode, Transform } from "@/rendering";
import {
	drawMeasuredTextLayout,
	strokeMeasuredTextLayout,
} from "@/text/primitives";
import { resolveTextOutlineShadow } from "@/text/outline-shadow";
import type { MeasuredTextElement } from "@/text/measure-element";

export type TextNodeParams = TextElement & {
	transform: Transform;
	opacity: number;
	blendMode?: BlendMode;
	canvasCenter: { x: number; y: number };
	canvasHeight: number;
	textBaseline?: CanvasTextBaseline;
	worldTransformAt?: (time: number) => Transform;
	motionBlur?: number;
};

export interface ResolvedTextNodeState {
	transform: Transform;
	opacity: number;
	textColor: string;
	backgroundColor: string;
	effectPasses: EffectPass[][];
	/** Poses to average for motion blur. Null when off or when the layer is still. */
	motion: Transform[] | null;
	measuredText: MeasuredTextElement;
}

export class TextNode extends BaseNode<TextNodeParams, ResolvedTextNodeState> {}

export function renderTextToContext({
	node,
	ctx,
}: {
	node: TextNode;
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}): void {
	const resolved = node.resolved;
	if (!resolved) {
		return;
	}

	const x = resolved.transform.position.x + node.params.canvasCenter.x;
	const y = resolved.transform.position.y + node.params.canvasCenter.y;
	const baseline = node.params.textBaseline ?? "middle";

	ctx.save();
	ctx.translate(x, y);
	ctx.scale(resolved.transform.scaleX, resolved.transform.scaleY);
	if (resolved.transform.rotate) {
		ctx.rotate((resolved.transform.rotate * Math.PI) / 180);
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
