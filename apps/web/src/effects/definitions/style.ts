import type { EffectDefinition, EffectPass, EffectSpace } from "@/effects/types";
import { buildGaussianBlurPasses } from "./blur";
import {
	choice,
	defineLayerEffect,
	layerPass,
	radians,
	slider,
} from "./layer-effect";
import { readSrgbColorParam } from "./param-utils";

type PassSettings = Omit<Parameters<typeof layerPass>[0], "shader" | "mode">;

/** Mode numbers match the cases in spread.wgsl and layer_style.wgsl. */
const spread = (mode: number, pass: PassSettings) =>
	layerPass({ shader: "spread", mode, ...pass });
const layerStyle = (mode: number, pass: PassSettings) =>
	layerPass({ shader: "layer-style", mode, ...pass });

/**
 * Widens a silhouette by a radius. Each pass covers half of what is left, so a
 * wide border needs a handful of passes instead of thousands of samples.
 */
export function buildGrowPasses({
	space,
	radius,
	isSolidOutside = false,
}: {
	space: EffectSpace;
	radius: number;
	isSolidOutside?: boolean;
}): EffectPass[] {
	const passes: EffectPass[] = [];
	let left = radius;
	while (left > 0.01) {
		const step = left < 1.5 ? left : left / 2;
		passes.push(
			spread(0, {
				space,
				// Every other ring is turned by half a step to keep curves round.
				a: [step, passes.length % 2 === 0 ? 0 : Math.PI / 16, 0, 0],
				b: [isSolidOutside ? 1 : 0, 0, 0, 0],
			}),
		);
		left -= step;
	}
	return passes;
}

/** Puts a plain colour behind the picture, since thumbnails can't be see-through. */
export const backdropPass = (space: EffectSpace): EffectPass =>
	layerStyle(5, { space, a: [0, 0, 0, 0], b: [0.55, 0.58, 0.63, 1] });

const readColor = (params: Parameters<typeof readSrgbColorParam>[0]["params"], key: string) =>
	readSrgbColorParam({ params, key, fallback: [1, 1, 1] });

export const styleEffectDefinitions: EffectDefinition[] = [
	defineLayerEffect({
		type: "border",
		name: "Border",
		group: "Style",
		afterMask: true,
		preview: "inset",
		keywords: ["border", "outline", "stroke", "edge", "frame"],
		params: [
			{ key: "color", label: "Color", type: "color", default: "#ffffff" },
			slider("width", "Width", 12, 0, 150),
			choice("position", "Position", [
				["outside", "Outside"],
				["inside", "Inside"],
			]),
			slider("opacity", "Opacity", 100, 0, 100),
		],
		passes: ({ number, length, params, space }) => {
			const radius = length("width");
			if (radius <= 0) return [];
			const color = readColor(params, "color");
			const paint = {
				space,
				a: [0, 0, 0, 0] as [number, number, number, number],
				b: [...color, number("opacity") / 100] as [number, number, number, number],
			};
			return params.position === "inside"
				? [
						spread(1, { space, a: [0, 0, 0, 0] }),
						...buildGrowPasses({ space, radius, isSolidOutside: true }),
						layerStyle(2, paint),
					]
				: [...buildGrowPasses({ space, radius }), layerStyle(1, paint)];
		},
	}),
	defineLayerEffect({
		type: "drop-shadow",
		name: "Shadow",
		group: "Style",
		afterMask: true,
		preview: "inset",
		keywords: ["shadow", "drop", "depth", "lift"],
		params: [
			{ key: "color", label: "Color", type: "color", default: "#000000" },
			slider("opacity", "Opacity", 60, 0, 100),
			slider("distance", "Distance", 25, 0, 500),
			slider("angle", "Angle", 45, -180, 180),
			slider("blur", "Blur", 15, 0, 100),
			slider("grow", "Grow", 0, 0, 100),
		],
		passes: ({ number, length, params, space }) => {
			const angle = radians(number("angle"));
			const distance = length("distance");
			const sigma = length("blur");
			return [
				spread(2, {
					space,
					a: [Math.cos(angle) * distance, Math.sin(angle) * distance, 0, 0],
				}),
				...buildGrowPasses({ space, radius: length("grow") }),
				...buildGaussianBlurPasses({ sigmaX: sigma, sigmaY: sigma }),
				layerStyle(0, {
					space,
					a: [0, 0, 0, 0],
					b: [...readColor(params, "color"), number("opacity") / 100],
				}),
			];
		},
	}),
	defineLayerEffect({
		type: "gradient-overlay",
		name: "Gradient",
		group: "Style",
		preview: "inset",
		keywords: ["gradient", "color", "overlay", "tint"],
		params: [
			{ key: "color", label: "First color", type: "color", default: "#f472b6" },
			{ key: "colorEnd", label: "Second color", type: "color", default: "#3b82f6" },
			choice("shape", "Shape", [
				["linear", "Linear"],
				["radial", "Radial"],
			]),
			{
				...slider("angle", "Angle", 90, -360, 360),
				dependencies: [{ param: "shape", equals: "linear" }],
			},
			slider("amount", "Amount", 100, 0, 100),
		],
		passes: ({ number, params, space }) => [
			layerStyle(params.shape === "radial" ? 4 : 3, {
				space,
				a: [...readColor(params, "color"), radians(number("angle"))],
				b: [...readColor(params, "colorEnd"), number("amount") / 100],
			}),
		],
	}),
];
