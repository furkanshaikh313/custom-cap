import { polygonOutline } from "../outline";
import { FILL_PARAMS, paintShape, STROKE_PARAMS, strokeInset } from "../shape-style";
import type { GraphicDefinition } from "../types";

export const starGraphicDefinition: GraphicDefinition = {
	id: "star",
	name: "Star",
	keywords: ["star", "sparkle", "burst"],
	params: [
		...FILL_PARAMS,
		...STROKE_PARAMS,
		{
			key: "points",
			label: "Points",
			type: "number",
			default: 5,
			min: 3,
			max: 12,
			step: 1,
			shortLabel: "P",
		},
		{
			key: "depth",
			label: "Depth",
			type: "number",
			default: 45,
			min: 1,
			max: 99,
			step: 1,
			shortLabel: "D",
		},
	],
	render({ ctx, params, width, height }) {
		const inset = strokeInset(params);
		const points = Math.max(3, Math.min(12, Math.round(Number(params.points ?? 5))));
		const depth = Math.max(1, Math.min(99, Number(params.depth ?? 45))) / 100;
		const outerRadius = Math.max(1, Math.min(width, height) / 2 - inset);
		const outline = polygonOutline({
			corners: Array.from({ length: points * 2 }, (_, index) => {
				const radius = index % 2 === 0 ? outerRadius : outerRadius * depth;
				const angle = -Math.PI / 2 + (index * Math.PI) / points;
				return {
					x: width / 2 + Math.cos(angle) * radius,
					y: height / 2 + Math.sin(angle) * radius,
				};
			}),
		});

		ctx.clearRect(0, 0, width, height);
		paintShape({ ctx, params, width, height, outline });
	},
};
