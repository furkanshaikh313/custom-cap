import type { EffectDefinition } from "@/effects/types";
import { readSrgbColorParam, readUnitParam } from "./param-utils";

export const CHROMA_KEY_SHADER = "chroma-key";

export const chromaKeyEffectDefinition: EffectDefinition = {
	type: "chroma-key",
	name: "Chroma key",
	category: "effect",
	panel: "chroma-key",
	group: "Keying",
	keywords: ["chroma", "key", "green screen", "blue screen", "remove background"],
	params: [
				// Like CapCut, no colour is keyed until one is picked from the video.
		{ key: "keyColor", label: "Color", type: "color", default: "" },
		{ key: "intensity", label: "Intensity", type: "number", default: 20, min: 0, max: 100, step: 1 },
		{ key: "shadow", label: "Shadow", type: "number", default: 0, min: 0, max: 100, step: 1 },
		{ key: "edgeFeather", label: "Feather edge", type: "number", default: 0, min: 0, max: 100, step: 1 },
		{ key: "cleanup", label: "Clean up edge", type: "number", default: 0, min: 0, max: 100, step: 1 },
		{ key: "spill", label: "Spill removal", type: "number", default: 50, min: 0, max: 100, step: 1 },
	],
	renderer: {
		passes: [
			{
				shader: CHROMA_KEY_SHADER,
				uniforms: ({ effectParams }) => ({
					u_key_color: readSrgbColorParam({ params: effectParams, key: "keyColor", fallback: [0, 1, 0] }),
					u_intensity: hasKeyColor(effectParams.keyColor)
						? Math.max(0, readUnitParam({ params: effectParams, key: "intensity" }))
						: 0,
					u_shadow: Math.max(0, readUnitParam({ params: effectParams, key: "shadow" })),
					u_edge_feather: Math.max(0, readUnitParam({ params: effectParams, key: "edgeFeather" })),
					u_spill: Math.max(0, readUnitParam({ params: effectParams, key: "spill" })),
					u_cleanup: Math.max(0, readUnitParam({ params: effectParams, key: "cleanup" })),
				}),
			},
		],
	},
};

/** A key colour counts once one has been picked (older projects stored "#00ff00" by default). */
export function hasKeyColor(value: unknown): boolean {
	return typeof value === "string" && value.trim() !== "";
}
