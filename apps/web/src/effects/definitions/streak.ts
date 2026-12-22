import type { EffectDefinition } from "@/effects/types";
import { defineLayerEffect, layerPass, radians, slider } from "./layer-effect";

/** Mode numbers match rust/crates/effects/src/shaders/streak.wgsl. */
export const streakEffectDefinitions: EffectDefinition[] = [
	defineLayerEffect({
		type: "directional-blur",
		name: "Directional blur",
		group: "Blur",
		keywords: ["directional", "motion", "speed", "streak"],
		params: [
			slider("length", "Length", 120, 0, 600),
			slider("angle", "Angle", 0, -180, 180),
		],
		passes: ({ number, length, space }) => [
			layerPass({
				shader: "streak",
				mode: 0,
				space,
				a: [length("length"), radians(number("angle")), 0, 0],
			}),
		],
	}),
	defineLayerEffect({
		type: "spin-blur",
		name: "Spin blur",
		group: "Blur",
		keywords: ["spin", "radial", "rotate", "circular"],
		params: [slider("amount", "Amount", 15, 0, 180)],
		passes: ({ number, space }) => [
			layerPass({
				shader: "streak",
				mode: 1,
				space,
				a: [radians(number("amount")), 0, 0, 0],
			}),
		],
	}),
	defineLayerEffect({
		type: "zoom-blur",
		name: "Zoom blur",
		group: "Blur",
		keywords: ["zoom", "radial", "rush", "warp speed"],
		params: [slider("amount", "Amount", 25, 0, 100)],
		passes: ({ number, space }) => [
			layerPass({
				shader: "streak",
				mode: 2,
				space,
				a: [number("amount") / 100, 0, 0, 0],
			}),
		],
	}),
];
