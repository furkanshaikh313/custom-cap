import type { EffectDefinition } from "@/effects/types";
import type { NumberParamDefinition } from "@/params";
import { readUnitParam } from "./param-utils";

export const COLOR_ADJUST_SHADER = "color-adjust";

/** Shader uniform ← param key, in panel order (uniforms are matched by name in Rust). */
const ADJUST_FIELDS = [
	// Color
	{ uniform: "u_temperature", key: "temperature", label: "Temperature", bipolar: true },
	{ uniform: "u_tint", key: "tint", label: "Tint", bipolar: true },
	{ uniform: "u_saturation", key: "saturation", label: "Saturation", bipolar: true },
	{ uniform: "u_vibrance", key: "vibrance", label: "Vibrance", bipolar: true },
	// Lightness
	{ uniform: "u_exposure", key: "exposure", label: "Exposure", bipolar: true },
	{ uniform: "u_brightness", key: "brightness", label: "Brightness", bipolar: true },
	{ uniform: "u_contrast", key: "contrast", label: "Contrast", bipolar: true },
	{ uniform: "u_highlights", key: "highlights", label: "Highlights", bipolar: true },
	{ uniform: "u_shadows", key: "shadows", label: "Shadows", bipolar: true },
	{ uniform: "u_whites", key: "whites", label: "Whites", bipolar: true },
	{ uniform: "u_blacks", key: "blacks", label: "Blacks", bipolar: true },
	{ uniform: "u_brilliance", key: "brilliance", label: "Brilliance", bipolar: true },
	// Effects
	{ uniform: "u_sharpen", key: "sharpen", label: "Sharpen", bipolar: false },
	{ uniform: "u_clarity", key: "clarity", label: "Clarity", bipolar: true },
	{ uniform: "u_grain", key: "grain", label: "Grain", bipolar: false },
	{ uniform: "u_fade", key: "fade", label: "Fade", bipolar: false },
	{ uniform: "u_vignette", key: "vignette", label: "Vignette", bipolar: true },
] as const;

export const adjustEffectDefinition: EffectDefinition = {
	type: "adjust",
	name: "Adjust",
	category: "adjustment",
	keywords: ["adjust", "color", "brightness", "contrast", "saturation", "exposure", "temperature", "grade"],
	params: ADJUST_FIELDS.map(
		(field): NumberParamDefinition => ({
			key: field.key,
			label: field.label,
			type: "number",
			default: 0,
			min: field.bipolar ? -100 : 0,
			max: 100,
			step: 1,
		}),
	),
	renderer: {
		passes: [
			{
				shader: COLOR_ADJUST_SHADER,
				uniforms: ({ effectParams }) =>
					Object.fromEntries(
						ADJUST_FIELDS.map((field) => [
							field.uniform,
							readUnitParam({ params: effectParams, key: field.key }),
						]),
					),
			},
		],
	},
};
