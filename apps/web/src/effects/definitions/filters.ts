import type { EffectDefinition } from "@/effects/types";
import { composeColorOps } from "@/effects/filters/color-matrix";
import { FILTER_PRESETS, type FilterPreset } from "@/effects/filters/presets";
import { readNumberParam } from "./param-utils";

export const COLOR_MATRIX_SHADER = "color-matrix";
export const FILTER_TYPE_PREFIX = "filter:";

function buildFilterDefinition(preset: FilterPreset): EffectDefinition {
	const matrix = composeColorOps(preset.ops);
	return {
		type: `${FILTER_TYPE_PREFIX}${preset.id}`,
		name: preset.name,
		category: "filter",
		group: preset.group,
		keywords: ["filter", "look", preset.group.toLowerCase(), preset.name.toLowerCase()],
		params: [
			{ key: "strength", label: "Intensity", type: "number", default: 100, min: 0, max: 100, step: 1 },
		],
		renderer: {
			passes: [
				{
					shader: COLOR_MATRIX_SHADER,
					uniforms: ({ effectParams }) => ({
						u_row_r: matrix[0],
						u_row_g: matrix[1],
						u_row_b: matrix[2],
						u_strength: Math.max(0, Math.min(1, readNumberParam({ params: effectParams, key: "strength", fallback: 100 }) / 100)),
					}),
				},
			],
		},
	};
}

export const filterEffectDefinitions: EffectDefinition[] = FILTER_PRESETS.map(buildFilterDefinition);
