import type { EffectDefinition } from "@/effects/types";
import { readSrgbColorParam, readUnitParam } from "./param-utils";

export const CHROMA_KEY_SHADER = "chroma-key";

export const chromaKeyEffectDefinition: EffectDefinition = {
	type: "chroma-key",
	name: "Chroma key",
	category: "effect",
	keywords: ["chroma", "key", "green screen", "blue screen", "remove background"],
	params: [
		{ key: "keyColor", label: "Color", type: "color", default: "#00ff00" },
		{ key: "intensity", label: "Intensity", type: "number", default: 30, min: 0, max: 100, step: 1 },
		{ key: "shadow", label: "Shadow", type: "number", default: 0, min: 0, max: 100, step: 1 },
		{ key: "edgeFeather", label: "Edge feather", type: "number", default: 10, min: 0, max: 100, step: 1 },
		{ key: "spill", label: "Spill removal", type: "number", default: 50, min: 0, max: 100, step: 1 },
	],
	renderer: {
		passes: [
			{
				shader: CHROMA_KEY_SHADER,
				uniforms: ({ effectParams }) => ({
					u_key_color: readSrgbColorParam({ params: effectParams, key: "keyColor", fallback: [0, 1, 0] }),
					u_intensity: Math.max(0, readUnitParam({ params: effectParams, key: "intensity" })),
					u_shadow: Math.max(0, readUnitParam({ params: effectParams, key: "shadow" })),
					u_edge_feather: Math.max(0, readUnitParam({ params: effectParams, key: "edgeFeather" })),
					u_spill: Math.max(0, readUnitParam({ params: effectParams, key: "spill" })),
				}),
			},
		],
	},
};
