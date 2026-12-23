import { z } from "zod";
import { SEGMENT_EASINGS } from "@/animation/easing";
import { effectsRegistry } from "@/effects";
import { graphicsRegistry, registerDefaultGraphics } from "@/graphics";
import { MUSIC_CATEGORIES, SFX_CATEGORIES } from "@/library/audio/types";
import { masksRegistry } from "@/masks";
import { getBuiltInElementParams } from "@/params/registry";
import { SPEED_CURVE_PRESETS } from "@/retime";
import { TEMPLATES } from "@/templates/catalog";
import { templateDuration } from "@/templates/types";
import { TEXT_STYLE_PRESETS } from "@/text/presets";
import type { ElementType } from "@/timeline";
import { BUILTIN_PRESETS } from "@/timeline/components/graph-editor/easing-presets";
import { TRANSITION_DEFINITIONS } from "@/transitions/definitions";
import { defineCommand } from "../command";
import { describeSetting, getMaskSettings, listFonts } from "../settings";

interface CatalogItem {
	id: string;
	[key: string]: unknown;
}

const ELEMENT_TYPES: ElementType[] = [
	"video",
	"image",
	"text",
	"audio",
	"sticker",
	"graphic",
];

const catalogs = {
	settings: () =>
		ELEMENT_TYPES.map((type) => ({
			id: type,
			settings: getBuiltInElementParams({ type }).map(describeSetting),
		})),
	effects: () =>
		effectsRegistry.getAll().map((effect) => ({
			id: effect.type,
			name: effect.name,
			category: effect.category ?? "effect",
			...(effect.group ? { group: effect.group } : {}),
			settings: effect.params.map(describeSetting),
		})),
	transitions: () =>
		TRANSITION_DEFINITIONS.map(({ type, name, group }) => ({
			id: type,
			name,
			group,
		})),
	masks: () =>
		masksRegistry.getAll().map((mask) => ({
			id: mask.type,
			name: mask.name,
			settings: getMaskSettings(mask.type).map(describeSetting),
		})),
	shapes: () => {
		registerDefaultGraphics();
		return graphicsRegistry
			.getAll()
			.filter(({ isInternal }) => !isInternal)
			.map((shape) => ({
				id: shape.id,
				name: shape.name,
				settings: shape.params.map(describeSetting),
			}));
	},
	textStyles: () =>
		TEXT_STYLE_PRESETS.map(({ id, name, group }) => ({ id, name, group })),
	templates: () =>
		TEMPLATES.map((template) => ({
			id: template.id,
			name: template.name,
			category: template.category,
			aspect: template.aspect,
			description: template.description,
			duration: templateDuration(template),
			slots: template.slots.map(({ duration }) => duration),
			texts: template.texts.map(({ text }) => text),
			musicQuery: template.musicQuery,
		})),
	speedCurves: () =>
		SPEED_CURVE_PRESETS.map(({ id, name, points }) => ({ id, name, points })),
	easings: () => [
		{ id: "hold", name: "Hold" },
		...BUILTIN_PRESETS.map(({ id, label, value }) => ({
			id,
			name: label,
			curve: value,
		})),
		...SEGMENT_EASINGS.map(({ type, label, amountLabel, min, max, ...easing }) => ({
			id: type,
			name: label,
			usage: { type, amount: easing.default },
			amount: { means: amountLabel, min, max },
		})),
	],
	fonts: async () => (await listFonts()).map((id) => ({ id })),
	audio: () => [
		...MUSIC_CATEGORIES.map((item) => ({ ...item, kind: "music" })),
		...SFX_CATEGORIES.map((item) => ({ ...item, kind: "sfx" })),
	],
} satisfies Record<string, () => CatalogItem[] | Promise<CatalogItem[]>>;

type CatalogKind = keyof typeof catalogs;

export const catalogCommands = [
	defineCommand({
		name: "catalog.list",
		description:
			"What the editor has to offer, with the ids the other commands take. \"settings\" is what each kind of element can be set to; \"graphic\" settings go for every shape.",
		params: z.strictObject({
			kind: z.enum(Object.keys(catalogs) as [CatalogKind, ...CatalogKind[]]),
			query: z
				.string()
				.optional()
				.describe("Only what has this in its id, name, group or category"),
			isBrief: z
				.boolean()
				.default(false)
				.describe("Leave out the settings of each item"),
		}),
		isGlobal: true,
		run: async (_context, { kind, query, isBrief }) => {
			const items: CatalogItem[] = await catalogs[kind]();
			const wanted = query?.trim().toLowerCase();
			return {
				items: items
					.filter(
						({ id, name, group, category }) =>
							!wanted ||
							[id, name, group, category].some((text) =>
								String(text ?? "").toLowerCase().includes(wanted),
							),
					)
					.map(({ settings, ...item }) =>
						settings && !isBrief ? { ...item, settings } : item,
					),
			};
		},
	}),
];
