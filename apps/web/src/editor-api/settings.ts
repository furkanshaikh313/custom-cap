import { z } from "zod";
import { effectsRegistry } from "@/effects";
import { customFonts } from "@/fonts/custom-fonts";
import { loadFontAtlas, loadFonts } from "@/fonts/google-fonts";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import { getGraphicDefinition } from "@/graphics";
import { masksRegistry } from "@/masks";
import type { MaskType } from "@/masks/types";
import {
	coerceParamValue,
	type ParamDefinition,
	type ParamValue,
	type ParamValues,
} from "@/params";
import { getElementParams } from "@/params/registry";
import type { TimelineElement } from "@/timeline";
import { CommandError } from "./command";

export const settingsSchema = z.record(
	z.string(),
	z.union([z.number(), z.string(), z.boolean()]),
);

/** Every setting an element has, whatever its kind. */
export function getSettings(element: TimelineElement): readonly ParamDefinition[] {
	const own = getElementParams({ element });
	if (element.type === "graphic") {
		return [
			...own,
			...getGraphicDefinition({ definitionId: element.definitionId }).params,
		];
	}
	return element.type === "effect"
		? [...own, ...effectsRegistry.get(element.effectType).params]
		: own;
}

/** The panel has a button for inverting, so it isn't among a mask's settings. */
export const getMaskSettings = (type: MaskType): ParamDefinition[] => [
	...masksRegistry.get(type).params,
	{ key: "inverted", label: "Inverted", type: "boolean", default: false },
];

export function describeSetting(setting: ParamDefinition) {
	return {
		key: setting.key,
		label: setting.label,
		type: setting.type,
		default: setting.default,
		...(setting.type === "number"
			? { min: setting.min, max: setting.max, step: setting.step }
			: {}),
		...(setting.type === "select"
			? { options: setting.options.map(({ value }) => value) }
			: {}),
		...(setting.keyframable === false ? { keyframes: false } : {}),
		...(setting.dependencies ? { onlyWhen: setting.dependencies } : {}),
	};
}

function describeAllowed(setting: ParamDefinition): string {
	if (setting.type === "select") {
		return setting.options.map(({ value }) => `"${value}"`).join(", ");
	}
	if (setting.type === "number") return "a number";
	return setting.type === "boolean" ? "true or false" : "text";
}

export function readSetting({
	setting,
	value,
}: {
	setting: ParamDefinition;
	value: unknown;
}): ParamValue {
	const read = coerceParamValue({ param: setting, value });
	const isColor =
		setting.type !== "color" || CSS.supports("color", String(value));
	if (read !== null && isColor) return read;
	throw new CommandError(
		`"${setting.key}" can't be ${JSON.stringify(value)}. It takes ${
			isColor ? describeAllowed(setting) : 'a color such as "#ff8800"'
		}.`,
	);
}

/** Checks settings and rounds them the way the settings panel does. */
export async function readSettings({
	settings,
	values,
}: {
	settings: readonly ParamDefinition[];
	values: Record<string, unknown>;
}): Promise<ParamValues> {
	const result: ParamValues = {};
	for (const [key, value] of Object.entries(values)) {
		const setting = settings.find((item) => item.key === key);
		if (!setting) {
			throw new CommandError(
				`There is no setting "${key}". There are: ${settings
					.map((item) => item.key)
					.join(", ")}.`,
			);
		}
		result[key] = readSetting({ setting, value });
		if (setting.type === "font") await useFont(String(value));
	}
	return result;
}

export async function listFonts(): Promise<string[]> {
	const [atlas] = await Promise.all([loadFontAtlas(), customFonts.load()]);
	return [
		...customFonts.getFamilies(),
		...SYSTEM_FONTS,
		...Object.keys(atlas?.fonts ?? {}),
	];
}

async function useFont(family: string): Promise<void> {
	if (!(await listFonts()).includes(family)) {
		throw new CommandError(
			`There is no font "${family}". catalog.list with kind "fonts" lists them.`,
		);
	}
	await loadFonts({ families: [family] });
}
