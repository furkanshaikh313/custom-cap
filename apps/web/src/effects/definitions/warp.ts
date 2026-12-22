import type { EffectDefinition, EffectPass } from "@/effects/types";
import {
	defineLayerEffect,
	layerPass,
	radians,
	slider,
	speedSlider,
	toggle,
} from "./layer-effect";

/** Mode numbers match the cases in rust/crates/effects/src/shaders/warp.wgsl. */
const warp = (
	mode: number,
	pass: Omit<Parameters<typeof layerPass>[0], "shader" | "mode">,
): EffectPass[] => [layerPass({ shader: "warp", mode, ...pass })];

const TURN = Math.PI * 2;
const direction = slider("direction", "Direction", 0, -180, 180);

export const repeatEffectDefinitions: EffectDefinition[] = [
	defineLayerEffect({
		type: "tile",
		name: "Tile",
		group: "Repeat",
		keywords: ["tile", "repeat", "wall", "pattern"],
		params: [
			slider("count", "Tiles", 3, 1, 12, 0.1),
			toggle("mirrored", "Mirror every other", false),
			speedSlider(0, -3, 3),
			direction,
		],
		passes: ({ number, params, phase, space }) => {
			// Speed is tiles per second.
			const travel = phase / number("count");
			const angle = radians(number("direction"));
			return warp(7, {
				space,
				a: [
					number("count"),
					params.mirrored ? 1 : 0,
					Math.cos(angle) * travel,
					Math.sin(angle) * travel,
				],
				samples: Math.min(4, Math.ceil(number("count") / 2)),
			});
		},
	}),
	defineLayerEffect({
		type: "grid",
		name: "Grid",
		group: "Repeat",
		keywords: ["grid", "split", "screens", "collage"],
		params: [
			slider("columns", "Columns", 2, 1, 10),
			slider("rows", "Rows", 2, 1, 10),
			slider("gap", "Gap", 0, 0, 100),
		],
		passes: ({ number, length, space }) => {
			// Rounded so keyframing between counts never shows part of a cell.
			const columns = Math.round(number("columns"));
			const rows = Math.round(number("rows"));
			return warp(8, {
				space,
				a: [columns, rows, length("gap"), 0],
				samples: Math.min(4, Math.min(columns, rows)),
			});
		},
	}),
	defineLayerEffect({
		type: "mirror",
		name: "Mirror",
		group: "Repeat",
		keywords: ["mirror", "reflect", "symmetry", "flip"],
		params: [
			slider("angle", "Angle", 0, -180, 180),
			slider("offset", "Position", 0, -100, 100),
		],
		passes: ({ number, space }) =>
			warp(5, {
				space,
				a: [
					radians(number("angle")),
					(number("offset") / 200) * space.size.width,
					0,
					0,
				],
			}),
	}),
	defineLayerEffect({
		type: "kaleidoscope",
		name: "Kaleidoscope",
		group: "Repeat",
		keywords: ["kaleidoscope", "symmetry", "pattern"],
		params: [
			slider("segments", "Segments", 6, 2, 24),
			slider("angle", "Angle", 0, -360, 360),
			slider("zoom", "Zoom", 100, 20, 400),
			speedSlider(0, -2, 2),
		],
		passes: ({ number, phase, space }) =>
			warp(6, {
				space,
				a: [
					Math.max(2, Math.round(number("segments"))),
					radians(number("angle")) + phase * TURN,
					Math.max(0.01, number("zoom") / 100),
					0,
				],
			}),
	}),
	defineLayerEffect({
		type: "radial-copies",
		name: "Radial copies",
		group: "Repeat",
		keywords: ["radial", "copies", "circle", "ring", "repeat"],
		params: [
			slider("count", "Copies", 8, 1, 32),
			// Percentages of the layer's shorter side and of its size.
			slider("distance", "Distance", 38, 0, 200),
			slider("size", "Size", 25, 1, 200),
			slider("angle", "Angle", 0, -360, 360),
			toggle("turned", "Turn with the circle", true),
			speedSlider(0, -2, 2),
		],
		passes: ({ number, params, phase, space }) =>
			warp(9, {
				space,
				a: [
					Math.max(1, Math.round(number("count"))),
					(number("distance") / 100) *
						Math.min(space.size.width, space.size.height),
					radians(number("angle")) + phase * TURN,
					params.turned ? 1 : 0,
				],
				b: [number("size") / 100, 0, 0, 0],
				samples: number("size") < 60 ? 2 : 1,
			}),
	}),
	defineLayerEffect({
		type: "stepped-copies",
		name: "Stepped copies",
		group: "Repeat",
		keywords: ["copies", "echo", "trail", "stack", "repeat"],
		params: [
			slider("count", "Copies", 5, 1, 32),
			slider("stepX", "Step across", 60, -500, 500),
			slider("stepY", "Step down", 40, -500, 500),
			slider("turn", "Turn per step", 0, -180, 180),
			slider("size", "Size per step", 90, 10, 150),
			slider("fade", "Fade per step", 0, 0, 100),
			toggle("inFront", "Copies in front", true),
		],
		passes: ({ number, length, params, space }) =>
			warp(10, {
				space,
				a: [
					Math.max(1, Math.round(number("count"))),
					length("stepX"),
					length("stepY"),
					radians(number("turn")),
				],
				b: [
					number("size") / 100,
					1 - number("fade") / 100,
					params.inFront === false ? 0 : 1,
					0,
				],
			}),
	}),
];

export const distortEffectDefinitions: EffectDefinition[] = [
	defineLayerEffect({
		type: "wave",
		name: "Wave",
		group: "Distort",
		isAnimated: true,
		keywords: ["wave", "wobble", "water", "flag"],
		params: [
			slider("height", "Height", 30, 0, 300),
			slider("length", "Length", 400, 20, 2000),
			direction,
			speedSlider(1, -5),
		],
		passes: ({ number, length, phase, space }) =>
			warp(1, {
				space,
				a: [
					length("height"),
					Math.max(1, length("length")),
					-phase * TURN,
					radians(number("direction")),
				],
			}),
	}),
	defineLayerEffect({
		type: "ripple",
		name: "Ripple",
		group: "Distort",
		isAnimated: true,
		keywords: ["ripple", "water", "drop", "rings"],
		params: [
			slider("height", "Height", 25, 0, 200),
			slider("length", "Length", 150, 20, 1000),
			slider("radius", "Radius", 60, 1, 150),
			speedSlider(1, -5),
		],
		passes: ({ length, radius, phase, space }) =>
			warp(2, {
				space,
				a: [
					length("height"),
					Math.max(1, length("length")),
					phase * TURN,
					radius("radius"),
				],
			}),
	}),
	defineLayerEffect({
		type: "twirl",
		name: "Twirl",
		group: "Distort",
		keywords: ["twirl", "swirl", "twist", "vortex"],
		params: [
			slider("angle", "Angle", 180, -1440, 1440),
			slider("radius", "Radius", 50, 1, 150),
		],
		passes: ({ number, radius, space }) =>
			warp(3, { space, a: [radians(number("angle")), radius("radius"), 0, 0] }),
	}),
	defineLayerEffect({
		type: "bulge",
		name: "Bulge",
		group: "Distort",
		keywords: ["bulge", "fisheye", "lens", "magnify"],
		params: [
			slider("strength", "Strength", 60, 0, 100),
			slider("radius", "Radius", 45, 1, 150),
		],
		passes: ({ number, radius, space }) =>
			warp(4, { space, a: [number("strength") / 100, radius("radius"), 0, 0] }),
	}),
	defineLayerEffect({
		type: "pinch",
		name: "Pinch",
		group: "Distort",
		keywords: ["pinch", "squeeze", "shrink"],
		params: [
			slider("strength", "Strength", 60, 0, 100),
			slider("radius", "Radius", 45, 1, 150),
		],
		passes: ({ number, radius, space }) =>
			warp(4, { space, a: [-number("strength") / 100, radius("radius"), 0, 0] }),
	}),
];
