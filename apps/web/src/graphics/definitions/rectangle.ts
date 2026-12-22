import { polygonOutline } from "../outline";
import { FILL_PARAMS, paintShape, STROKE_PARAMS, strokeInset } from "../shape-style";
import type { GraphicDefinition } from "../types";

export const rectangleGraphicDefinition: GraphicDefinition = {
	id: "rectangle",
	name: "Rectangle",
	keywords: ["rectangle", "square", "box"],
	params: [
		...FILL_PARAMS,
		...STROKE_PARAMS,
		{
			key: "cornerRadius",
			label: "Corner radius",
			type: "number",
			default: 0,
			min: 0,
			max: 50,
			step: 1,
			shortLabel: "R",
		},
	],
	render({ ctx, params, width, height }) {
		const inset = strokeInset(params);
		const right = inset + Math.max(1, width - inset * 2);
		const bottom = inset + Math.max(1, height - inset * 2);
		const radiusPercent = Math.max(0, Math.min(50, Number(params.cornerRadius ?? 0)));
		const outline = polygonOutline({
			corners: [
				{ x: inset, y: inset },
				{ x: right, y: inset },
				{ x: right, y: bottom },
				{ x: inset, y: bottom },
			],
			radius: (Math.min(right - inset, bottom - inset) / 2) * (radiusPercent / 50),
		});

		ctx.clearRect(0, 0, width, height);
		paintShape({ ctx, params, width, height, outline });
	},
};
