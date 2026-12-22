import type {
	EffectDefinition,
	EffectPass,
	EffectScene,
	EffectSpace,
} from "@/effects/types";
import type {
	BooleanParamDefinition,
	NumberParamDefinition,
	ParamValues,
	SelectParamDefinition,
} from "@/params";
import { readNumberParam } from "./param-utils";

type Four = [number, number, number, number];

export const radians = (degrees: number) => (degrees * Math.PI) / 180;

export const slider = (
	key: string,
	label: string,
	fallback: number,
	min: number,
	max: number,
	step = 1,
): NumberParamDefinition => ({
	key,
	label,
	type: "number",
	default: fallback,
	min,
	max,
	step,
});

/** "speed" is added up over time by the renderer (see effects/timing.ts). */
export const speedSlider = (fallback: number, min = 0, max = 5) =>
	slider("speed", "Speed", fallback, min, max, 0.05);

export const toggle = (
	key: string,
	label: string,
	fallback: boolean,
): BooleanParamDefinition => ({ key, label, type: "boolean", default: fallback });

export const choice = (
	key: string,
	label: string,
	options: Array<[value: string, label: string]>,
): SelectParamDefinition => ({
	key,
	label,
	type: "select",
	default: options[0][0],
	options: options.map(([value, optionLabel]) => ({ value, label: optionLabel })),
});

/** One pass of a shader that shares the layer effect uniforms. */
export function layerPass({
	shader,
	mode,
	space,
	a,
	b = [0, 0, 0, 0],
	samples = 1,
}: {
	shader: "warp" | "streak" | "stylise" | "spread" | "layer-style";
	mode: number;
	space: EffectSpace;
	a: Four;
	b?: Four;
	/** Samples per pixel along each axis, for effects that shrink the picture. */
	samples?: number;
}): EffectPass {
	return {
		shader,
		uniforms: {
			u_mode: mode,
			u_edge: space.fillsCanvas ? 1 : 0,
			u_center: [space.center.x, space.center.y],
			u_size: [space.size.width, space.size.height],
			u_rotation: space.rotation,
			u_samples: samples,
			u_a: a,
			u_b: b,
		},
	};
}

export interface LayerEffectContext extends EffectScene {
	params: ParamValues;
	number: (key: string) => number;
	/** A length set in 1080p pixels, in canvas pixels. */
	length: (key: string) => number;
	/** A radius set as a percentage of the layer's longer side, in canvas pixels. */
	radius: (key: string) => number;
}

export function layerEffectContext({
	effectParams,
	scene,
}: {
	effectParams: ParamValues;
	scene: EffectScene;
}): LayerEffectContext {
	const number = (key: string) => readNumberParam({ params: effectParams, key });
	const { size, unit } = scene.space;
	return {
		...scene,
		params: effectParams,
		number,
		length: (key) => number(key) * unit,
		radius: (key) =>
			Math.max(1, (number(key) / 100) * Math.max(size.width, size.height)),
	};
}

export function defineLayerEffect({
	passes,
	...definition
}: Omit<EffectDefinition, "renderer"> & {
	passes: (context: LayerEffectContext) => EffectPass[];
}): EffectDefinition {
	return {
		...definition,
		renderer: {
			passes: [],
			buildPasses: ({ effectParams, scene }) =>
				passes(layerEffectContext({ effectParams, scene })),
		},
	};
}
