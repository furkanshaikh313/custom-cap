import type { EffectDefinition } from "@/effects/types";
import type { NumberParamDefinition, ParamDefinition } from "@/params";
import { readNumberParam, readUnitParam } from "./param-utils";
import { CURVE_CHANNELS, IDENTITY_CURVE, sampleCurve } from "../color-tools/curves";
import { decodeLutTable } from "../color-tools/lut";

const percent = (
	key: string,
	label: string,
	{ min = -100, fallback = 0 }: { min?: number; fallback?: number } = {},
): NumberParamDefinition => ({
	key,
	label,
	type: "number",
	default: fallback,
	min,
	max: 100,
	step: 1,
});

/** CapCut-style HSL colour bands, in wheel order. */
export const HSL_BANDS = [
	{ key: "red", label: "Red", swatch: "#e5484d" },
	{ key: "orange", label: "Orange", swatch: "#f76b15" },
	{ key: "yellow", label: "Yellow", swatch: "#ffd60a" },
	{ key: "green", label: "Green", swatch: "#30a46c" },
	{ key: "cyan", label: "Cyan", swatch: "#05c3db" },
	{ key: "blue", label: "Blue", swatch: "#3e63dd" },
	{ key: "purple", label: "Purple", swatch: "#8e4ec6" },
	{ key: "magenta", label: "Magenta", swatch: "#d6409f" },
] as const;

export const HSL_CHANNELS = [
	{ suffix: "Hue", label: "Hue" },
	{ suffix: "Saturation", label: "Saturation" },
	{ suffix: "Lightness", label: "Brightness" },
] as const;

export const hslParamKey = (band: string, suffix: string) => `${band}${suffix}`;

export const hslEffectDefinition: EffectDefinition = {
	type: "hsl",
	name: "HSL",
	category: "adjustment",
	panel: "hsl",
	keywords: ["hsl", "hue", "saturation", "lightness", "color", "selective"],
	params: HSL_BANDS.flatMap((band) =>
		HSL_CHANNELS.map((channel) =>
			percent(hslParamKey(band.key, channel.suffix), `${band.label} ${channel.label.toLowerCase()}`),
		),
	),
	renderer: {
		passes: [
			{
				shader: "hsl",
				uniforms: ({ effectParams }) =>
					Object.fromEntries(
						HSL_BANDS.map((band) => [
							`u_${band.key}`,
							HSL_CHANNELS.map((channel) =>
								readUnitParam({ params: effectParams, key: hslParamKey(band.key, channel.suffix) }),
							),
						]),
					),
			},
		],
	},
};

export const curvesEffectDefinition: EffectDefinition = {
	type: "curves",
	name: "Curves",
	category: "adjustment",
	panel: "curves",
	keywords: ["curves", "tone", "rgb", "luma", "contrast"],
	params: CURVE_CHANNELS.map(
		(channel): ParamDefinition => ({
			key: channel,
			label: channel === "luma" ? "Luma" : channel[0].toUpperCase() + channel.slice(1),
			type: "text",
			default: IDENTITY_CURVE,
			keyframable: false,
		}),
	),
	renderer: {
		passes: [
			{
				shader: "curves",
				uniforms: ({ effectParams }) =>
					Object.fromEntries(
						CURVE_CHANNELS.map((channel) => [`u_${channel}`, sampleCurve(effectParams[channel])]),
					),
			},
		],
	},
};

export const COLOR_WHEELS = [
	{ key: "shadows", label: "Shadows" },
	{ key: "midtones", label: "Midtones" },
	{ key: "highlights", label: "Highlights" },
	{ key: "offset", label: "Offset" },
] as const;

export const wheelParamKey = (wheel: string, channel: "R" | "G" | "B") => `${wheel}${channel}`;

export const colorWheelsEffectDefinition: EffectDefinition = {
	type: "color-wheels",
	name: "Color wheel",
	category: "adjustment",
	panel: "color-wheels",
	keywords: ["color wheel", "lift", "gamma", "gain", "offset", "grade", "primary"],
	params: [
		percent("intensity", "Intensity", { min: 0, fallback: 100 }),
		...COLOR_WHEELS.flatMap((wheel) =>
			(["R", "G", "B"] as const).map((channel) =>
				percent(wheelParamKey(wheel.key, channel), `${wheel.label} ${channel}`),
			),
		),
	],
	renderer: {
		passes: [
			{
				shader: "color-wheels",
				uniforms: ({ effectParams }) => ({
					...Object.fromEntries(
						COLOR_WHEELS.map((wheel) => [
							`u_${wheel.key}`,
							(["R", "G", "B"] as const).map((channel) =>
								readUnitParam({ params: effectParams, key: wheelParamKey(wheel.key, channel) }),
							),
						]),
					),
					u_intensity: Math.max(0, readUnitParam({ params: effectParams, key: "intensity" })),
				}),
			},
		],
	},
};

export const lutEffectDefinition: EffectDefinition = {
	type: "lut",
	name: "LUT",
	category: "adjustment",
	panel: "lut",
	keywords: ["lut", "cube", "look", "grade", "film"],
	params: [
		{ key: "lutName", label: "Name", type: "text", default: "", keyframable: false },
		{ key: "lutTable", label: "Table", type: "text", default: "", keyframable: false },
		percent("intensity", "Intensity", { min: 0, fallback: 100 }),
		{ key: "protectSkin", label: "Protect skin tone", type: "boolean", default: false },
	],
	renderer: {
		passes: [
			{
				shader: "lut",
				uniforms: ({ effectParams }) => ({
					u_intensity: Math.max(0, readNumberParam({ params: effectParams, key: "intensity", fallback: 100 }) / 100),
					u_skin_protect: effectParams.protectSkin === true ? 1 : 0,
					u_table: decodeLutTable(effectParams.lutTable),
				}),
			},
		],
	},
};

export const colorToolEffectDefinitions = [
	hslEffectDefinition,
	curvesEffectDefinition,
	colorWheelsEffectDefinition,
	lutEffectDefinition,
];
