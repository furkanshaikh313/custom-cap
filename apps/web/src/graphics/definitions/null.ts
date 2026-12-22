import type { GraphicDefinition } from "../types";

export const NULL_GRAPHIC_ID = "null";

const LINE_WIDTH = 10;
const COLOR = "#ff4d4d";

/**
 * An invisible controller for other layers to follow. Drawn as an outlined box
 * with a cross while editing; the scene builder leaves it out of exports.
 */
export const nullGraphicDefinition: GraphicDefinition = {
	id: NULL_GRAPHIC_ID,
	name: "Null",
	keywords: ["null", "controller", "parent", "link", "empty"],
	params: [],
	render({ ctx, width, height }) {
		ctx.clearRect(0, 0, width, height);
		ctx.strokeStyle = COLOR;
		ctx.lineWidth = LINE_WIDTH;
		ctx.strokeRect(
			LINE_WIDTH / 2,
			LINE_WIDTH / 2,
			width - LINE_WIDTH,
			height - LINE_WIDTH,
		);
		const arm = Math.min(width, height) / 6;
		ctx.beginPath();
		ctx.moveTo(width / 2 - arm, height / 2);
		ctx.lineTo(width / 2 + arm, height / 2);
		ctx.moveTo(width / 2, height / 2 - arm);
		ctx.lineTo(width / 2, height / 2 + arm);
		ctx.stroke();
	},
};
