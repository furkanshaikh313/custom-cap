import { ellipseOutline } from "../outline";
import { FILL_PARAMS, paintShape, STROKE_PARAMS, strokeInset } from "../shape-style";
import type { GraphicDefinition } from "../types";

export const ellipseGraphicDefinition: GraphicDefinition = {
	id: "ellipse",
	name: "Ellipse",
	keywords: ["ellipse", "circle", "oval"],
	params: [
		...FILL_PARAMS,
		...STROKE_PARAMS,
	],
	render({ ctx, params, width, height }) {
		const inset = strokeInset(params);
		const outline = ellipseOutline({
			center: { x: width / 2, y: height / 2 },
			radiusX: Math.max(1, width / 2 - inset),
			radiusY: Math.max(1, height / 2 - inset),
		});

		ctx.clearRect(0, 0, width, height);
		paintShape({ ctx, params, width, height, outline });
	},
};
