import type { EffectDefinition, EffectPass } from "@/effects/types";
import { buildGaussianBlurPasses } from "./blur";
import {
	choice,
	defineLayerEffect,
	layerPass,
	radians,
	slider,
	speedSlider,
	toggle,
} from "./layer-effect";
import { readSrgbColorParam } from "./param-utils";

/** Mode numbers match the cases in rust/crates/effects/src/shaders/stylise.wgsl. */
const stylise = (
	mode: number,
	pass: Omit<Parameters<typeof layerPass>[0], "shader" | "mode">,
): EffectPass[] => [layerPass({ shader: "stylise", mode, ...pass })];

const GRAIN_FRAMES_PER_SECOND = 24;

export const styliseEffectDefinitions: EffectDefinition[] = [
	defineLayerEffect({
		type: "glow",
		name: "Glow",
		group: "Stylise",
		keywords: ["glow", "bloom", "neon", "light"],
		params: [
			slider("strength", "Strength", 100, 0, 400),
			slider("radius", "Radius", 40, 1, 200),
			slider("threshold", "Threshold", 50, 0, 100),
			slider("tint", "Tint", 0, 0, 100),
			{ key: "color", label: "Tint color", type: "color", default: "#ffd27a" },
		],
		passes: ({ number, length, params, space }) => {
			const [r, g, b] = readSrgbColorParam({
				params,
				key: "color",
				fallback: [1, 1, 1],
			});
			const sigma = length("radius");
			return [
				...stylise(7, {
					space,
					a: [number("threshold") / 100, 0, 0, 0],
					b: [r, g, b, number("tint") / 100],
				}),
				...buildGaussianBlurPasses({ sigmaX: sigma, sigmaY: sigma }),
				{ shader: "glow", uniforms: { u_strength: number("strength") / 100 } },
			];
		},
	}),
	defineLayerEffect({
		type: "rgb-split",
		name: "RGB split",
		group: "Stylise",
		keywords: ["rgb", "split", "chromatic", "aberration", "glitch"],
		params: [
			slider("distance", "Distance", 15, 0, 200),
			slider("angle", "Angle", 0, -180, 180),
		],
		passes: ({ number, length, space }) => {
			const angle = radians(number("angle"));
			return stylise(0, {
				space,
				a: [
					Math.cos(angle) * length("distance"),
					Math.sin(angle) * length("distance"),
					0,
					0,
				],
			});
		},
	}),
	defineLayerEffect({
		type: "pixelate",
		name: "Pixelate",
		group: "Stylise",
		keywords: ["pixelate", "mosaic", "blocks", "8-bit", "censor"],
		params: [slider("size", "Block size", 30, 1, 300)],
		passes: ({ length, space }) =>
			stylise(1, { space, a: [Math.max(1, length("size")), 0, 0, 0] }),
	}),
	defineLayerEffect({
		type: "halftone",
		name: "Halftone",
		group: "Stylise",
		keywords: ["halftone", "dots", "comic", "print", "newspaper"],
		params: [
			slider("size", "Dot spacing", 16, 4, 100),
			slider("angle", "Angle", 45, -90, 90),
			toggle("colored", "Keep colors", false),
		],
		passes: ({ number, length, params, space }) =>
			stylise(2, {
				space,
				a: [
					Math.max(2, length("size")),
					radians(number("angle")),
					params.colored ? 1 : 0,
					0,
				],
			}),
	}),
	defineLayerEffect({
		type: "posterize",
		name: "Posterize",
		group: "Stylise",
		keywords: ["posterize", "levels", "flat", "poster"],
		params: [slider("levels", "Levels", 5, 2, 32)],
		passes: ({ number, space }) =>
			stylise(3, { space, a: [Math.round(number("levels")), 0, 0, 0] }),
	}),
	defineLayerEffect({
		type: "edges",
		name: "Edges",
		group: "Stylise",
		keywords: ["edges", "outline", "sketch", "neon", "lines"],
		params: [
			slider("strength", "Strength", 100, 0, 400),
			slider("width", "Line width", 2, 1, 12, 0.5),
			{ key: "color", label: "Line color", type: "color", default: "#ffffff" },
			choice("background", "Background", [
				["black", "Black"],
				["picture", "Picture"],
				["empty", "Transparent"],
			]),
		],
		passes: ({ number, length, params, space }) => {
			const [r, g, b] = readSrgbColorParam({
				params,
				key: "color",
				fallback: [1, 1, 1],
			});
			return stylise(4, {
				space,
				a: [
					number("strength") / 100,
					Math.max(1, length("width")),
					Math.max(0, ["black", "picture", "empty"].indexOf(String(params.background))),
					0,
				],
				b: [r, g, b, 1],
			});
		},
	}),
	defineLayerEffect({
		type: "grain",
		name: "Grain",
		group: "Stylise",
		isAnimated: true,
		keywords: ["grain", "noise", "film", "static"],
		params: [
			slider("amount", "Amount", 30, 0, 100),
			slider("size", "Size", 2, 1, 20, 0.5),
			toggle("colored", "Colored", false),
			toggle("moving", "Moving", true),
		],
		passes: ({ number, length, params, time, space }) =>
			stylise(5, {
				space,
				a: [
					number("amount") / 100,
					Math.max(1, length("size")),
					params.moving === false
						? 0
						: Math.floor(time * GRAIN_FRAMES_PER_SECOND + 1e-6) % 997,
					params.colored ? 1 : 0,
				],
			}),
	}),
	defineLayerEffect({
		type: "scan-lines",
		name: "Scan lines",
		group: "Stylise",
		isAnimated: true,
		keywords: ["scan", "lines", "crt", "tv", "retro", "vhs"],
		params: [
			slider("spacing", "Spacing", 8, 2, 100),
			slider("darkness", "Darkness", 40, 0, 100),
			speedSlider(1, -20, 20),
		],
		passes: ({ number, length, phase, space }) =>
			stylise(6, {
				space,
				a: [Math.max(2, length("spacing")), number("darkness") / 100, phase, 0],
			}),
	}),
];
