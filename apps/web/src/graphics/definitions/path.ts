import type { ParamDefinition } from "@/params";
import { outlineBounds } from "../outline";
import { parsePenPath, penPathOutline, serializePenPath } from "../pen-path";
import { FILL_PARAMS, paintShape, STROKE_PARAMS } from "../shape-style";
import type { GraphicDefinition } from "../types";

export const PATH_GRAPHIC_ID = "path";

const DEFAULT_OVERRIDES: Record<string, string | number> = {
	fillType: "none",
	stroke: "#ffffff",
	strokeWidth: 8,
};

const withDefault = (param: ParamDefinition): ParamDefinition =>
	param.key in DEFAULT_OVERRIDES
		? ({ ...param, default: DEFAULT_OVERRIDES[param.key] } as ParamDefinition)
		: param;

const DEFAULT_PATH = serializePenPath({
	closed: false,
	points: [
		{ x: -150, y: 40, in: { x: 0, y: 0 }, out: { x: 50, y: -110 } },
		{ x: 0, y: 0, in: { x: -40, y: -50 }, out: { x: 40, y: 50 } },
		{ x: 150, y: -40, in: { x: -50, y: 110 }, out: { x: 0, y: 0 } },
	],
});

export const pathGraphicDefinition: GraphicDefinition = {
	id: PATH_GRAPHIC_ID,
	name: "Pen path",
	keywords: ["pen", "path", "line", "curve", "draw", "freehand"],
	params: [
		...FILL_PARAMS.map(withDefault),
		...STROKE_PARAMS.map(withDefault),
		{
			key: "path",
			label: "Path",
			type: "text",
			default: DEFAULT_PATH,
			keyframable: false,
			isHidden: true,
		},
	],
	/** Grows evenly from the middle, so the layer's position never depends on its points. */
	getSize({ params }) {
		const bounds = outlineBounds(penPathOutline(parsePenPath(params.path)));
		const strokeWidth = Math.max(0, Number(params.strokeWidth ?? 0));
		const spill =
			(params.strokeAlign === "outside" ? strokeWidth : strokeWidth / 2) + 2;
		const reach = (low = 0, high = 0) =>
			Math.ceil(Math.max(Math.abs(low), Math.abs(high)) + spill) * 2;
		return {
			width: reach(bounds?.left, bounds?.right),
			height: reach(bounds?.top, bounds?.bottom),
		};
	},
	render({ ctx, params, width, height }) {
		const size = this.getSize?.({ params }) ?? { width, height };
		const scale = Math.min(width / size.width, height / size.height);
		ctx.clearRect(0, 0, width, height);
		ctx.save();
		ctx.translate(width / 2, height / 2);
		ctx.scale(scale, scale);
		ctx.translate(-size.width / 2, -size.height / 2);
		const outline = penPathOutline(parsePenPath(params.path));
		const shift = (point: { x: number; y: number }) => ({
			x: point.x + size.width / 2,
			y: point.y + size.height / 2,
		});
		paintShape({
			ctx,
			params,
			...size,
			outline: {
				...outline,
				segments: outline.segments.map(({ from, c1, c2, to }) => ({
					from: shift(from),
					c1: shift(c1),
					c2: shift(c2),
					to: shift(to),
				})),
			},
		});
		ctx.restore();
	},
};
