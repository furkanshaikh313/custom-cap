import type { ParamDefinition, ParamValues } from "@/params";
import type { EffectCarry } from "./timing";

export interface Effect {
	id: string;
	type: string;
	params: ParamValues;
	enabled: boolean;
	/** Set on the second half of a split clip. */
	carry?: EffectCarry;
}

/** Where the picture an effect works on sits, in canvas pixels. */
export interface EffectSpace {
	canvas: { width: number; height: number };
	center: { x: number; y: number };
	size: { width: number; height: number };
	/** Radians. */
	rotation: number;
	/** Canvas pixels per pixel of a 1080p frame, so effects look the same at any size. */
	unit: number;
	fillsCanvas: boolean;
}

export interface EffectScene {
	space: EffectSpace;
	/** Seconds since the clip started. */
	time: number;
	/** The "speed" setting added up since the clip started. Same as `time` without one. */
	phase: number;
}

/** A change to a layer's placement. Distances are canvas pixels, turns are degrees. */
export interface EffectMotion {
	x: number;
	y: number;
	rotate: number;
	scale: number;
	/** What the layer turns and scales about: 0 is its middle, -0.5 its top edge. */
	pivotY: number;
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
		scene: EffectScene;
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
	/** A purpose-built editor in the clip's Effects tab instead of plain sliders. */
	panel?: "hsl" | "curves" | "color-wheels" | "lut" | "chroma-key";
	keywords: string[];
	params: ParamDefinition[];
	renderer: EffectRendererConfig;
	/**
	 * For effects that move the layer. Clips use this instead of the renderer, so
	 * masks move along and motion blur sees the movement.
	 */
	motion?: (params: { effectParams: ParamValues; scene: EffectScene }) => EffectMotion;
	/** Drawn after the layer's mask, so it follows the masked shape. */
	afterMask?: boolean;
	/** "inset" shrinks the thumbnail's picture, for effects seen around the layer. */
	preview?: "inset";
	/** Changes by itself over time, so its thumbnail plays on hover. */
	isAnimated?: boolean;
}
