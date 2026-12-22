import type { GraphicStrokeAlign } from "./definitions/shared";

type GraphicRenderContext =
	| CanvasRenderingContext2D
	| OffscreenCanvasRenderingContext2D;

interface StrokeLook {
	strokeWidth: number;
	strokeColor: string;
	lineCap: CanvasLineCap;
	dash: number[];
}

function createTempCanvas({
	width,
	height,
}: {
	width: number;
	height: number;
}): OffscreenCanvas | HTMLCanvasElement {
	try {
		return new OffscreenCanvas(width, height);
	} catch {
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		return canvas;
	}
}

function applyStroke({
	ctx,
	path,
	strokeWidth,
	strokeColor,
	lineCap,
	dash,
}: StrokeLook & {
	ctx: GraphicRenderContext;
	path: Path2D;
}) {
	ctx.strokeStyle = strokeColor;
	ctx.lineWidth = strokeWidth;
	ctx.lineCap = lineCap;
	ctx.setLineDash(dash);
	ctx.stroke(path);
	ctx.setLineDash([]);
}

export function applyAlignedStroke({
	ctx,
	path,
	shape,
	strokeWidth,
	strokeAlign,
	strokeColor,
	lineCap,
	dash,
}: StrokeLook & {
	ctx: GraphicRenderContext;
	/** What to draw. May be only part of the shape's edge. */
	path: Path2D;
	/** The whole shape, which decides what is inside and outside. */
	shape: Path2D;
	strokeAlign: GraphicStrokeAlign;
}): void {
	if (strokeWidth <= 0) {
		return;
	}

	if (strokeAlign === "inside") {
		ctx.save();
		ctx.clip(shape);
		applyStroke({
			ctx,
			path,
			strokeWidth: strokeWidth * 2,
			strokeColor,
			lineCap,
			dash,
		});
		ctx.restore();
		return;
	}

	if (strokeAlign === "outside") {
		const strokeCanvas = createTempCanvas({
			width: ctx.canvas.width,
			height: ctx.canvas.height,
		});
		const strokeCtx = strokeCanvas.getContext("2d") as GraphicRenderContext | null;
		if (!strokeCtx) {
			return;
		}

		strokeCtx.setTransform(ctx.getTransform());
		applyStroke({
			ctx: strokeCtx,
			path,
			strokeWidth: strokeWidth * 2,
			strokeColor,
			lineCap,
			dash,
		});

		// Keep only the outer half of the doubled stroke so alpha fills do not
		// leave a visible inner stroke behind.
		strokeCtx.globalCompositeOperation = "destination-out";
		strokeCtx.fill(shape);

		ctx.save();
		ctx.resetTransform();
		ctx.drawImage(strokeCanvas, 0, 0);
		ctx.restore();
		return;
	}

	applyStroke({
		ctx,
		path,
		strokeWidth,
		strokeColor,
		lineCap,
		dash,
	});
}
