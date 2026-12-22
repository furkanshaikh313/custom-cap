import { polygonOutline } from "../outline";
import { FILL_PARAMS, paintShape, STROKE_PARAMS, strokeInset } from "../shape-style";
import type { GraphicDefinition } from "../types";

export const polygonGraphicDefinition: GraphicDefinition = {
	id: "polygon",
	name: "Polygon",
	keywords: ["polygon", "triangle", "pentagon", "hexagon", "diamond"],
	params: [
		...FILL_PARAMS,
		...STROKE_PARAMS,
		{
			key: "sides",
			label: "Sides",
			type: "number",
			default: 5,
			min: 3,
			max: 12,
			step: 1,
			shortLabel: "S",
		},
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
		const sides = Math.max(3, Math.min(12, Math.round(Number(params.sides ?? 5))));
		const radius = Math.max(1, Math.min(width, height) / 2 - inset);
		const radiusPercent = Math.max(0, Math.min(50, Number(params.cornerRadius ?? 0)));
		const outline = polygonOutline({
			corners: Array.from({ length: sides }, (_, index) => {
				const angle = -Math.PI / 2 + (index * Math.PI * 2) / sides;
				return {
					x: width / 2 + Math.cos(angle) * radius,
					y: height / 2 + Math.sin(angle) * radius,
				};
			}),
			radius: radius * Math.sin(Math.PI / sides) * (radiusPercent / 50),
		});

		ctx.clearRect(0, 0, width, height);
		paintShape({ ctx, params, width, height, outline });
	},
};
