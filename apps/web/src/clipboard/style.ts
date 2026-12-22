import type { ElementAnimations } from "@/animation/types";
import type { Effect } from "@/effects/types";
import { FILL_PARAMS, STROKE_PARAMS } from "@/graphics/shape-style";
import type { ParamValues } from "@/params";

/** How a layer looks, without what it is, where it is or when it plays. */
export interface LayerStyle {
	params: ParamValues;
	/** Keyframes of the look, timed from the start of the layer. */
	animations: ElementAnimations;
	effects: Effect[];
}

interface StyledLayer {
	type: string;
	params: ParamValues;
	animations?: ElementAnimations;
	effects?: Effect[];
}

const SHAPE_KEYS = new Set(
	[...FILL_PARAMS, ...STROKE_PARAMS].map((param) => param.key),
);
const SHARED_KEYS = new Set(["opacity", "blendMode"]);
const TEXT_KEYS_LEFT_OUT = new Set(["content", "motionBlur"]);
const TEXT_PREFIXES_LEFT_OUT = ["transform.", "effects.", "params."];

const isEffectPath = (path: string) => path.startsWith("effects.");

/** Whether a setting is part of the look of this type of layer. */
function isStyleKey({ type, key }: { type: string; key: string }): boolean {
	if (SHARED_KEYS.has(key)) return true;
	if (type === "graphic") return SHAPE_KEYS.has(key);
	return (
		type === "text" &&
		!TEXT_PREFIXES_LEFT_OUT.some((prefix) => key.startsWith(prefix)) &&
		!SHAPE_KEYS.has(key) &&
		!TEXT_KEYS_LEFT_OUT.has(key)
	);
}

/** The setting a keyframe path belongs to. Shapes store theirs as `params.<key>`. */
const keyOfPath = ({ type, path }: { type: string; path: string }) =>
	type === "graphic" && path.startsWith("params.")
		? path.slice("params.".length)
		: path;

function pick<T>(
	record: Record<string, T>,
	keep: (key: string) => boolean,
): Record<string, T> {
	return Object.fromEntries(
		Object.entries(record).filter(([key]) => keep(key)),
	);
}

export function readLayerStyle(layer: StyledLayer): LayerStyle {
	const { type, params, animations = {}, effects = [] } = layer;
	return structuredClone({
		params: pick(params, (key) => isStyleKey({ type, key })),
		animations: pick(
			animations,
			(path) =>
				isEffectPath(path) ||
				isStyleKey({ type, key: keyOfPath({ type, path }) }),
		),
		// `carry` belongs to the second half of a split clip, not to the look.
		effects: effects.map(({ carry: _carry, ...effect }) => effect),
	});
}

/**
 * The changes that give a layer a copied look. Only settings both layers have
 * are taken over, so a shape's fill never lands on text.
 */
export function applyLayerStyle({
	layer,
	style,
}: {
	layer: StyledLayer;
	style: LayerStyle;
}): Required<Pick<StyledLayer, "params" | "animations" | "effects">> {
	const copy = structuredClone(style);
	const isTaken = (key: string) => isStyleKey({ type: layer.type, key });
	const taken = pick(copy.params, isTaken);
	// Old keyframes of a copied setting go too, or they would hide its new value.
	const isReplaced = (path: string) => {
		if (isEffectPath(path)) return true;
		const key = keyOfPath({ type: layer.type, path });
		return isTaken(key) && (key in copy.params || path in copy.animations);
	};
	return {
		params: { ...layer.params, ...taken },
		animations: {
			...pick(layer.animations ?? {}, (key) => !isReplaced(key)),
			...pick(copy.animations, isReplaced),
		},
		effects: copy.effects,
	};
}
