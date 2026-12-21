import type { ParamDefinition, ParamValues } from "@/params";

export interface Effect {
	id: string;
	type: string;
	params: ParamValues;
	enabled: boolean;
}

export type EffectUniformValue = number | number[];

export interface EffectPass {
	shader: string;
	uniforms: Record<string, EffectUniformValue>;
}

export interface EffectPassTemplate {
	shader: string;
	uniforms(params: {
		effectParams: ParamValues;
		width: number;
		height: number;
	}): Record<string, EffectUniformValue>;
}

export interface EffectRendererConfig {
	passes: EffectPassTemplate[];
	buildPasses?: (params: {
		effectParams: ParamValues;
		width: number;
		height: number;
	}) => EffectPass[];
}

/** Which library panel an effect is listed in. Defaults to "effect". */
export type EffectCategory = "effect" | "filter" | "adjustment";

export interface EffectDefinition {
	type: string;
	name: string;
	category?: EffectCategory;
	/** Optional sub-group within the category (e.g. "Portrait", "Film" for filters). */
	group?: string;
	keywords: string[];
	params: ParamDefinition[];
	renderer: EffectRendererConfig;
}
