import { z } from "zod";
import type { EditorCore } from "@/core";
import { effectsRegistry } from "@/effects";
import { buildDefaultMaskInstance, masksRegistry } from "@/masks";
import type { Mask } from "@/masks/types";
import { getVisibleElementsWithBounds } from "@/preview/element-bounds";
import {
	isMaskableElement,
	isVisualElement,
	type MaskableElement,
} from "@/timeline";
import { findCutsOnTrack } from "@/transitions/cuts";
import { TRANSITION_DEFINITIONS } from "@/transitions/definitions";
import { generateUUID } from "@/utils/id";
import { CommandError, defineCommand } from "../command";
import { answerWithOne, describeElementFully, isAnimated } from "../describe";
import { findElement, pickById } from "../lookup";
import { getMaskSettings, readSettings, settingsSchema } from "../settings";
import { toSeconds, toTicks } from "../time";

const settingsParam = settingsSchema.default({});

const describeFully = ({ editor, id }: { editor: EditorCore; id: string }) => ({
	element: describeElementFully(findElement({ editor, id }).element),
});

function findEffect({
	editor,
	id,
	effect: effectId,
}: {
	editor: EditorCore;
	id: string;
	effect: string;
}) {
	const { ref, element } = findElement({ editor, id });
	const effects = "effects" in element ? (element.effects ?? []) : [];
	const index = effects.findIndex((item) => item.id === effectId);
	if (index < 0) {
		throw new CommandError(
			`"${element.name}" has no effect "${effectId}". elements.get lists them.`,
		);
	}
	return { ref, element, effect: effects[index], index, count: effects.length };
}

function findMaskable({ editor, id }: { editor: EditorCore; id: string }) {
	const { ref, element } = findElement({ editor, id });
	if (!isMaskableElement(element)) {
		throw new CommandError("Only videos, images, shapes and groups can have a mask");
	}
	return { ref, element };
}

/** How big an element is on the canvas, which a new mask starts out from. */
function measure({ editor, element }: { editor: EditorCore; element: MaskableElement }) {
	const time = Math.min(
		Math.max(editor.playback.getCurrentTime(), element.startTime),
		element.startTime + element.duration - 1,
	);
	const bounds = getVisibleElementsWithBounds({
		tracks: editor.scenes.getActiveScene().tracks,
		currentTime: time,
		canvasSize: editor.project.getActive().settings.canvasSize,
		mediaAssets: editor.media.getAssets(),
	}).find((item) => item.elementId === element.id)?.bounds;
	return bounds && { width: bounds.width, height: bounds.height };
}

const maskPoint = z.strictObject({
	x: z.number(),
	y: z.number(),
	inX: z.number().default(0),
	inY: z.number().default(0),
	outX: z.number().default(0),
	outY: z.number().default(0),
});
const maskChanges = {
	settings: settingsParam,
	points: z
		.array(maskPoint)
		.min(3)
		.optional()
		.describe(
			"For a freeform mask: its corners, as shares of the element's size from its middle (-0.5 to 0.5). in and out are curve handles relative to the point",
		),
};

async function changeMask({
	mask,
	settings,
	points,
}: {
	mask: Mask;
	settings: Record<string, unknown>;
	points?: z.output<typeof maskPoint>[];
}): Promise<Mask> {
	if (points && mask.type !== "freeform") {
		throw new CommandError("Only a freeform mask has points");
	}
	return {
		...mask,
		params: {
			...mask.params,
			...(await readSettings({
				settings: getMaskSettings(mask.type),
				values: settings,
			})),
			...(points
				? {
						closed: true,
						path: points.map((point) => ({ ...point, id: generateUUID() })),
					}
				: {}),
		},
	} as Mask;
}

export const lookCommands = [
	defineCommand({
		name: "effects.add",
		description:
			'Puts an effect, filter or adjustment on an element. catalog.list with kind "effects" lists them.',
		params: z.strictObject({
			element: z.string(),
			effect: z.string(),
			settings: settingsParam,
		}),
		run: async ({ editor }, { element: id, effect, settings }) => {
			const { ref, element } = findElement({ editor, id });
			if (!isVisualElement(element)) {
				throw new CommandError(`"${element.name}" can't have effects`);
			}
			if (!effectsRegistry.has(effect)) {
				throw new CommandError(
					`There is no effect "${effect}". catalog.list with kind "effects" lists them.`,
				);
			}
			const params = await readSettings({
				settings: effectsRegistry.get(effect).params,
				values: settings,
			});
			const effectId = editor.timeline.addClipEffect({
				...ref,
				effectType: effect,
			});
			if (Object.keys(params).length > 0) {
				editor.timeline.updateClipEffectParams({ ...ref, effectId, params });
			}
			return { effect: effectId, ...describeFully({ editor, id }) };
		},
	}),
	defineCommand({
		name: "effects.update",
		description:
			"Changes an effect on an element: its settings, whether it is on, or its place in the order.",
		params: z.strictObject({
			element: z.string(),
			effect: z.string().describe("The effect's id on this element"),
			settings: settingsParam,
			enabled: z.boolean().optional(),
			index: z.number().int().min(0).optional(),
		}),
		run: async ({ editor }, params) => {
			const { ref, element, effect, index, count } = findEffect({
				editor,
				id: params.element,
				effect: params.effect,
			});
			for (const key of Object.keys(params.settings)) {
				if (
					isAnimated({ element, property: `effects.${effect.id}.params.${key}` })
				) {
					throw new CommandError(
						`"${key}" has keyframes, which decide its value. Use keyframes.set or keyframes.remove.`,
					);
				}
			}
			const settings = await readSettings({
				settings: effectsRegistry.get(effect.type).params,
				values: params.settings,
			});
			if (Object.keys(settings).length > 0) {
				editor.timeline.updateClipEffectParams({
					...ref,
					effectId: effect.id,
					params: settings,
				});
			}
			if (params.enabled !== undefined && params.enabled !== effect.enabled) {
				editor.timeline.toggleClipEffect({ ...ref, effectId: effect.id });
			}
			if (params.index !== undefined && params.index !== index) {
				editor.timeline.reorderClipEffects({
					...ref,
					fromIndex: index,
					toIndex: Math.min(params.index, count - 1),
				});
			}
			return describeFully({ editor, id: params.element });
		},
	}),
	defineCommand({
		name: "effects.remove",
		description: "Takes an effect off an element.",
		params: z.strictObject({ element: z.string(), effect: z.string() }),
		run: ({ editor }, { element, effect }) => {
			const { ref } = findEffect({ editor, id: element, effect });
			editor.timeline.removeClipEffect({ ...ref, effectId: effect });
			return describeFully({ editor, id: element });
		},
	}),
	defineCommand({
		name: "masks.set",
		description:
			'Gives an element a mask in place of the one it has. catalog.list with kind "masks" lists the shapes and their settings.',
		params: z.strictObject({
			element: z.string(),
			mask: z.string(),
			...maskChanges,
		}),
		run: async ({ editor }, params) => {
			const { ref, element } = findMaskable({ editor, id: params.element });
			const { type } = pickById({
				items: masksRegistry.getAll(),
				id: params.mask,
				getId: (item) => item.type,
				what: "mask",
				listedBy: 'catalog.list with kind "masks"',
			});
			if (type === "freeform" && !params.points) {
				throw new CommandError("A freeform mask needs points");
			}
			const mask = await changeMask({
				...params,
				mask: buildDefaultMaskInstance({
					maskType: type,
					elementSize: measure({ editor, element }),
				}),
			});
			editor.timeline.updateElements({
				updates: [{ ...ref, patch: { masks: [mask] } }],
			});
			return describeFully({ editor, id: params.element });
		},
	}),
	defineCommand({
		name: "masks.update",
		description: "Changes an element's mask. The setting inverted turns it inside out.",
		params: z.strictObject({ element: z.string(), ...maskChanges }),
		run: async ({ editor }, params) => {
			const { ref, element } = findMaskable({ editor, id: params.element });
			const [current, ...rest] = element.masks ?? [];
			if (!current) throw new CommandError(`"${element.name}" has no mask`);
			const mask = await changeMask({ ...params, mask: current });
			editor.timeline.updateElements({
				updates: [{ ...ref, patch: { masks: [mask, ...rest] } }],
			});
			return describeFully({ editor, id: params.element });
		},
	}),
	defineCommand({
		name: "masks.remove",
		description: "Takes the mask off an element.",
		params: z.strictObject({ element: z.string() }),
		run: ({ editor }, { element: id }) => {
			const { ref, element } = findMaskable({ editor, id });
			const mask = element.masks?.[0];
			if (!mask) throw new CommandError(`"${element.name}" has no mask`);
			editor.timeline.removeMask({ ...ref, maskId: mask.id });
			return answerWithOne({ editor, id });
		},
	}),
	defineCommand({
		name: "transitions.set",
		description:
			'Sets the transition into a clip from the one that ends where it starts, or removes it with null. catalog.list with kind "transitions" lists them.',
		params: z.strictObject({
			element: z.string().describe("The clip after the cut"),
			transition: z.string().nullable(),
			duration: z.number().positive().default(0.5),
		}),
		run: ({ editor }, { element: id, transition, duration }) => {
			const { ref, track } = findElement({ editor, id });
			if (transition === null) {
				editor.timeline.updateElements({
					updates: [{ ...ref, patch: { transitionIn: undefined } }],
				});
				return answerWithOne({ editor, id });
			}
			const { type } = pickById({
				items: TRANSITION_DEFINITIONS,
				id: transition,
				getId: (item) => item.type,
				what: "transition",
				listedBy: 'catalog.list with kind "transitions"',
			});
			const cut =
				track.type === "video"
					? findCutsOnTrack(track).find((item) => item.incomingElementId === id)
					: undefined;
			if (!cut) {
				throw new CommandError(
					"No clip ends where this one starts, on the same video track",
				);
			}
			const ticks = toTicks(duration);
			if (ticks > cut.maxDuration) {
				throw new CommandError(
					`The clips only have room for ${toSeconds(cut.maxDuration)} s`,
				);
			}
			editor.timeline.updateElements({
				updates: [{ ...ref, patch: { transitionIn: { type, duration: ticks } } }],
			});
			return answerWithOne({ editor, id });
		},
	}),
];
