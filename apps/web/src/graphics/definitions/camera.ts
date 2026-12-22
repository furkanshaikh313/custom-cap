import type { NumberParamDefinition } from "@/params";
import type { GraphicDefinition } from "../types";

export const CAMERA_GRAPHIC_ID = "camera";

const slider = (
	key: string,
	label: string,
	fallback: number,
	min: number,
	max: number,
): NumberParamDefinition => ({
	key,
	label,
	type: "number",
	default: fallback,
	min,
	max,
	step: 1,
});

/**
 * Looks at the layers in depth while it is on screen. It has no picture of its
 * own; its position and angles are the layer's own Transform settings.
 */
export const cameraGraphicDefinition: GraphicDefinition = {
	id: CAMERA_GRAPHIC_ID,
	name: "Camera",
	keywords: ["camera", "3d", "depth", "focus", "fog"],
	isInternal: true,
	params: [
		slider("zoom", "Zoom", 100, 10, 1000),
		{
			key: "orbit",
			label: "Rotate around",
			type: "select",
			default: "itself",
			keyframable: false,
			options: [
				{ value: "itself", label: "The camera itself" },
				{ value: "scene", label: "The middle of the scene" },
			],
		},
		slider("focusBlur", "Focus blur", 0, 0, 100),
		slider("focusDepth", "Focus depth", 0, -10_000, 50_000),
		slider("focusRange", "Focus range", 100, 0, 20_000),
		slider("fog", "Fog", 0, 0, 100),
		{ key: "fogColor", label: "Fog color", type: "color", default: "#c8d2dc" },
		slider("fogStart", "Fog starts at", 0, -10_000, 50_000),
		slider("fogEnd", "Fog is full at", 3000, -10_000, 50_000),
	],
	render({ ctx, width, height }) {
		ctx.clearRect(0, 0, width, height);
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(width * 0.05, height * 0.28, width * 0.58, height * 0.44);
		ctx.beginPath();
		ctx.moveTo(width * 0.68, height * 0.5);
		ctx.lineTo(width * 0.95, height * 0.3);
		ctx.lineTo(width * 0.95, height * 0.7);
		ctx.closePath();
		ctx.fill();
	},
};
