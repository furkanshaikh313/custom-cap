import type { ParamValues } from "@/params";

/** Outline and drop shadow for text, sized as a share of the font size so they scale with it. */
export interface TextOutlineShadow {
	stroke: { color: string; width: number } | null;
	shadow: { color: string; blur: number; offsetX: number; offsetY: number } | null;
}

function num(params: ParamValues, key: string, fallback: number): number {
	const value = params[key];
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function str(params: ParamValues, key: string, fallback: string): string {
	const value = params[key];
	return typeof value === "string" ? value : fallback;
}

/** Pixel sizes for a text element's outline and shadow at the given rendered font size. */
export function resolveTextOutlineShadow({
	params,
	scaledFontSize,
}: {
	params: ParamValues;
	scaledFontSize: number;
}): TextOutlineShadow {
	const unit = scaledFontSize / 100;
	const strokeWidth = num(params, "stroke.width", 0);
	const stroke =
		params["stroke.enabled"] === true && strokeWidth > 0
			? { color: str(params, "stroke.color", "#000000"), width: strokeWidth * unit }
			: null;
	const shadow =
		params["shadow.enabled"] === true
			? {
					color: str(params, "shadow.color", "#000000"),
					blur: num(params, "shadow.blur", 10) * unit,
					offsetX: num(params, "shadow.offsetX", 4) * unit,
					offsetY: num(params, "shadow.offsetY", 4) * unit,
				}
			: null;
	return { stroke, shadow };
}
