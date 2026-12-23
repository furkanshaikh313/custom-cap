import { z } from "zod";
import { InsertElementCommand } from "@/commands";
import type { EditorCore } from "@/core";
import {
	buildLayerStylePatch,
	getLayerStyle,
} from "@/core/managers/clipboard-manager";
import {
	getGraphicDefinition,
	getGraphicUnitScale,
	graphicsRegistry,
	PATH_GRAPHIC_ID,
	registerDefaultGraphics,
} from "@/graphics";
import { recenterPenPath, serializePenPath } from "@/graphics/pen-path";
import { addNullForLayers, setLayerParent } from "@/linking/commands";
import { addCamera } from "@/scene3d/add-camera";
import { isCamera } from "@/scene3d/camera";
import { resolveStickerIntrinsicSize } from "@/stickers";
import { parseShapeStickerId } from "@/stickers/providers/shapes";
import { TEXT_STYLE_PRESETS } from "@/text/presets";
import {
	canElementBeHidden,
	canElementHaveAudio,
	type CreateTimelineElement,
	type TimelineElement,
} from "@/timeline";
import { toElementDurationTicks } from "@/timeline/creation";
import {
	buildEffectElement,
	buildElementFromMedia,
	buildGraphicElement,
	buildStickerElement,
	buildTextElement,
	isVisualElement,
} from "@/timeline/element-utils";
import { buildMoveGroup, resolveGroupMove } from "@/timeline/group-move";
import { computeGroupResize } from "@/timeline/group-resize";
import { canElementGoOnTrack } from "@/timeline/placement";
import { canPlaceTimeSpansOnTrack } from "@/timeline/placement/overlap";
import { findNewTrackIndex } from "../track-place";
import { buildResizeMembers } from "@/timeline/controllers/resize-controller";
import { generateUUID } from "@/utils/id";
import { type MediaTime, subMediaTime } from "@/wasm";
import { effectsRegistry } from "@/effects";
import { CommandError, defineCommand } from "../command";
import { answerWith, answerWithOne, isAnimated } from "../describe";
import {
	findElement,
	findElements,
	findMedia,
	findTrack,
	openTracks,
	pickById,
} from "../lookup";
import { getSettings, readSettings, settingsSchema } from "../settings";
import { seconds, toFrame, toTicks } from "../time";

const elementIds = z.array(z.string()).min(1);
const length = z.number().positive().max(360_000);

/** Where a new element goes. */
const place = {
	start: seconds.optional().describe("Seconds. Left out, at the playhead"),
	track: z
		.string()
		.optional()
		.describe("Left out, a fitting track with room is used or made"),
	name: z.string().optional(),
};
const settingsParam = settingsSchema
	.default({})
	.describe("Settings by key. catalog.list with kind \"settings\" lists them");

const startOf = ({ editor, start }: { editor: EditorCore; start?: number }) =>
	start === undefined
		? editor.playback.getCurrentTime()
		: toFrame({ editor, value: start });

/** Adds an element, or says why it can't be. */
export function insert({
	editor,
	element,
	track,
	name,
}: {
	editor: EditorCore;
	element: CreateTimelineElement;
	track?: string;
	name?: string;
}) {
	if (track) {
		const target = findTrack({ editor, id: track });
		const isFitting =
			canElementGoOnTrack({
				elementType: element.type,
				trackType: target.type,
			}) && canPlaceTimeSpansOnTrack({ track: target, timeSpans: [element] });
		if (!isFitting) {
			throw new CommandError(
				`Track "${track}" isn't for this kind of element, or something is already there at that time`,
			);
		}
	}
	const command = new InsertElementCommand({
		element: name ? { ...element, name } : element,
		placement: track ? { mode: "explicit", trackId: track } : { mode: "auto" },
	});
	editor.command.execute({ command });
	if (!command.getTrackId()) {
		throw new CommandError("This couldn't be added to the timeline");
	}
	return answerWithOne({ editor, id: command.getElementId() });
}

/** Applies settings on top of an element's defaults. */
async function withSettings<T extends CreateTimelineElement>({
	element,
	values,
}: {
	element: T;
	values: Record<string, unknown>;
}): Promise<T> {
	const settings = getSettings({ ...element, id: "" } as TimelineElement);
	return {
		...element,
		params: { ...element.params, ...(await readSettings({ settings, values })) },
	};
}

const penPoint = z.strictObject({
	x: z.number(),
	y: z.number(),
	in: z.strictObject({ x: z.number(), y: z.number() }).optional(),
	out: z.strictObject({ x: z.number(), y: z.number() }).optional(),
});
const NO_HANDLE = { x: 0, y: 0 };

export const elementCommands = [
	defineCommand({
		name: "elements.addMedia",
		description:
			"Puts an imported video, image or sound on the timeline. The first one on an empty timeline sets the project's size and frame rate.",
		params: z.strictObject({
			media: z.string(),
			...place,
			sourceStart: seconds
				.optional()
				.describe("Where in the video or sound to begin, in seconds"),
			duration: length
				.optional()
				.describe("Left out, the whole media, or 5 seconds for an image"),
			settings: settingsParam,
		}),
		run: async ({ editor }, params) => {
			const asset = findMedia({ editor, id: params.media });
			const startTime = startOf({ editor, start: params.start });
			const full = toElementDurationTicks({ seconds: asset.duration });
			const built = buildElementFromMedia({
				mediaId: asset.id,
				mediaType: asset.type,
				name: asset.name,
				duration: full,
				startTime,
			});
			const element = await withSettings({ element: built, values: params.settings });
			if (asset.type === "image") {
				if (params.sourceStart !== undefined) {
					throw new CommandError("An image has no sourceStart");
				}
				if (params.duration) {
					element.duration = toFrame({ editor, value: params.duration });
				}
			} else {
				const trimStart = toTicks(params.sourceStart ?? 0);
				const rest = full - trimStart;
				if (rest <= 0) {
					throw new CommandError(`"${asset.name}" is only ${asset.duration} s long`);
				}
				const duration = params.duration
					? Math.min(rest, toFrame({ editor, value: params.duration }))
					: rest;
				element.trimStart = trimStart;
				element.duration = duration as MediaTime;
				element.trimEnd = (rest - duration) as MediaTime;
			}
			return insert({ editor, element, track: params.track, name: params.name });
		},
	}),
	defineCommand({
		name: "elements.addText",
		description: "Adds text.",
		params: z.strictObject({
			text: z.string().min(1),
			...place,
			duration: length.default(5),
			style: z
				.string()
				.optional()
				.describe('A ready-made look. catalog.list with kind "textStyles" lists them'),
			settings: settingsParam,
		}),
		run: async ({ editor }, params) => {
			const style =
				params.style === undefined
					? {}
					: pickById({
							items: TEXT_STYLE_PRESETS,
							id: params.style,
							getId: ({ id }) => id,
							what: "text style",
							listedBy: 'catalog.list with kind "textStyles"',
						}).params;
			const element = await withSettings({
				element: buildTextElement({
					raw: {
						name: params.name ?? params.text.slice(0, 40),
						duration: toFrame({ editor, value: params.duration }),
					},
					startTime: startOf({ editor, start: params.start }),
				}),
				values: { ...style, ...params.settings, content: params.text },
			});
			return insert({ editor, element, track: params.track });
		},
	}),
	defineCommand({
		name: "elements.addShape",
		description: 'Adds a shape. catalog.list with kind "shapes" lists them.',
		params: z.strictObject({
			shape: z.string(),
			...place,
			duration: length.default(5),
			settings: settingsParam,
		}),
		run: async ({ editor }, params) => {
			registerDefaultGraphics();
			if (
				!graphicsRegistry.has(params.shape) ||
				getGraphicDefinition({ definitionId: params.shape }).isInternal
			) {
				throw new CommandError(
					`There is no shape "${params.shape}". catalog.list with kind "shapes" lists them.`,
				);
			}
			const element = await withSettings({
				element: buildGraphicElement({
					definitionId: params.shape,
					startTime: startOf({ editor, start: params.start }),
				}),
				values: params.settings,
			});
			element.duration = toFrame({ editor, value: params.duration });
			return insert({ editor, element, track: params.track, name: params.name });
		},
	}),
	defineCommand({
		name: "elements.addPath",
		description:
			"Draws a pen path. Points are canvas pixels from the top left. A curve's handles, in and out, are relative to their point.",
		params: z.strictObject({
			points: z.array(penPoint).min(2),
			closed: z.boolean().default(false),
			...place,
			duration: length.default(5),
			settings: settingsParam,
		}),
		run: async ({ editor }, params) => {
			const canvas = editor.project.getActive().settings.canvasSize;
			const unit = getGraphicUnitScale(canvas);
			const scale = (point: { x: number; y: number }) => ({
				x: point.x / unit,
				y: point.y / unit,
			});
			const { path, moved } = recenterPenPath({
				closed: params.closed,
				points: params.points.map((point) => ({
					...scale({
						x: point.x - canvas.width / 2,
						y: point.y - canvas.height / 2,
					}),
					in: scale(point.in ?? NO_HANDLE),
					out: scale(point.out ?? NO_HANDLE),
				})),
			});
			const element = await withSettings({
				element: buildGraphicElement({
					definitionId: PATH_GRAPHIC_ID,
					name: "Pen path",
					startTime: startOf({ editor, start: params.start }),
					params: {
						path: serializePenPath(path),
						"transform.positionX": moved.x * unit,
						"transform.positionY": moved.y * unit,
					},
				}),
				values: params.settings,
			});
			element.duration = toFrame({ editor, value: params.duration });
			return insert({ editor, element, track: params.track, name: params.name });
		},
	}),
	defineCommand({
		name: "elements.addSticker",
		description: "Adds a sticker found with stickers.search.",
		params: z.strictObject({
			sticker: z.string(),
			...place,
			duration: length.default(5),
			settings: settingsParam,
		}),
		run: async ({ editor }, params) => {
			const startTime = startOf({ editor, start: params.start });
			const shape = params.sticker.startsWith("shapes:")
				? parseShapeStickerId({ stickerId: params.sticker })
				: null;
			let built: CreateTimelineElement;
			if (shape) {
				built = buildGraphicElement({
					definitionId: shape.definitionId,
					name: shape.name,
					startTime,
					params: shape.params,
				});
			} else {
				const size = await resolveStickerIntrinsicSize({
					stickerId: params.sticker,
				});
				built = buildStickerElement({
					stickerId: params.sticker,
					startTime,
					intrinsicWidth: size.width,
					intrinsicHeight: size.height,
				});
			}
			const element = await withSettings({
				element: built,
				values: params.settings,
			});
			element.duration = toFrame({ editor, value: params.duration });
			return insert({ editor, element, track: params.track, name: params.name });
		},
	}),
	defineCommand({
		name: "elements.addEffect",
		description:
			"Adds an effect, filter or adjustment as a layer of its own, which changes everything under it. effects.add puts one on a single element instead.",
		params: z.strictObject({
			effect: z.string(),
			...place,
			duration: length.default(5),
			settings: settingsParam,
		}),
		run: async ({ editor }, params) => {
			if (!effectsRegistry.has(params.effect)) {
				throw new CommandError(
					`There is no effect "${params.effect}". catalog.list with kind "effects" lists them.`,
				);
			}
			const element = await withSettings({
				element: buildEffectElement({
					effectType: params.effect,
					startTime: startOf({ editor, start: params.start }),
					duration: toFrame({ editor, value: params.duration }),
				}),
				values: params.settings,
			});
			return insert({ editor, element, track: params.track, name: params.name });
		},
	}),
	defineCommand({
		name: "elements.update",
		description:
			"Changes settings, the name, or whether elements are hidden or muted. Positions are pixels from the middle of the canvas, with y going down. Scale 1 fits the canvas.",
		params: z.strictObject({
			elements: elementIds,
			settings: settingsParam,
			name: z.string().min(1).optional(),
			hidden: z.boolean().optional(),
			muted: z.boolean().optional(),
		}),
		run: async ({ editor }, { elements, settings, name, hidden, muted }) => {
			const updates = [];
			for (const { ref, element } of findElements({ editor, ids: elements })) {
				if (hidden !== undefined && !canElementBeHidden(element)) {
					throw new CommandError(`"${element.name}" can't be hidden`);
				}
				if (muted !== undefined && !canElementHaveAudio(element)) {
					throw new CommandError(`"${element.name}" has no sound`);
				}
				for (const key of Object.keys(settings)) {
					if (
						isAnimated({ element, property: key }) ||
						isAnimated({ element, property: `params.${key}` })
					) {
						throw new CommandError(
							`"${key}" of "${element.name}" has keyframes, which decide its value. Use keyframes.set or keyframes.remove.`,
						);
					}
				}
				const params = {
					...(await readSettings({
						settings: getSettings(element),
						values: settings,
					})),
					...(muted !== undefined ? { muted } : {}),
				};
				updates.push({
					...ref,
					patch: {
						...(name ? { name } : {}),
						...(hidden !== undefined ? { hidden } : {}),
						...(Object.keys(params).length > 0 ? { params } : {}),
					} as Partial<TimelineElement>,
				});
			}
			editor.timeline.updateElements({ updates });
			return answerWith({ editor, ids: elements });
		},
	}),
	defineCommand({
		name: "elements.move",
		description:
			"Moves elements in time, to another track, or both. Several keep their distance to each other, and the first one decides where they go.",
		params: z.strictObject({
			elements: elementIds,
			start: seconds.optional().describe("New start of the first element"),
			by: z.number().optional().describe("Seconds to move by, instead of start"),
			track: z.string().optional().describe("A track for the first element"),
			newTrackAt: z
				.number()
				.int()
				.min(0)
				.optional()
				.describe(
					"Makes new tracks for the elements at this place in the list of tracks. 0 is the top",
				),
		}),
		run: ({ editor }, { elements, start, by, track, newTrackAt }) => {
			const found = findElements({ editor, ids: elements });
			const [first] = found;
			if (track) findTrack({ editor, id: track });
			const { tracks } = editor.scenes.getActiveScene();
			const newTrackIndex =
				newTrackAt === undefined
					? undefined
					: findNewTrackIndex({
							tracks: openTracks(editor),
							movedIds: new Set(elements),
							place: newTrackAt,
						});
			const group = buildMoveGroup({
				anchorRef: first.ref,
				selectedElements: found.map(({ ref }) => ref),
				tracks,
			});
			const value =
				start ??
				Math.max(0, first.element.startTime / toTicks(1) + (by ?? 0));
			const isTimed = start !== undefined || by !== undefined;
			const result =
				group &&
				resolveGroupMove({
					group,
					tracks,
					anchorStartTime: isTimed
						? toFrame({ editor, value })
						: first.element.startTime,
					target:
						newTrackIndex !== undefined
							? {
									kind: "newTracks",
									// Sounds go under the main track, everything else over it.
									anchorInsertIndex:
										first.element.type === "audio"
											? Math.min(
													openTracks(editor).length,
													Math.max(tracks.overlay.length + 1, newTrackIndex),
												)
											: Math.min(tracks.overlay.length, newTrackIndex),
									newTrackIds: found.map(() => generateUUID()),
								}
							: {
									kind: "existingTrack",
									anchorTargetTrackId: track ?? first.ref.trackId,
								},
				});
			if (!result) {
				throw new CommandError(
					'There is no room there, or the track is for another kind of element. Use another time or track, or newTrackAt.',
				);
			}
			editor.timeline.moveElements(result);
			return answerWith({ editor, ids: elements });
		},
	}),
	defineCommand({
		name: "elements.trim",
		description:
			"Moves an element's start or end on the timeline. It stops at the next element and where the media ends, so check the answer.",
		params: z.strictObject({
			element: z.string(),
			start: seconds.optional(),
			end: seconds.optional(),
		}),
		run: ({ editor }, { element: id, start, end }) => {
			const { fps } = editor.project.getActive().settings;
			for (const [side, value] of [
				["left", start],
				["right", end],
			] as const) {
				if (value === undefined) continue;
				const { ref, element } = findElement({ editor, id });
				const edge =
					side === "left"
						? element.startTime
						: ((element.startTime + element.duration) as MediaTime);
				const { updates } = computeGroupResize({
					members: buildResizeMembers({
						tracks: editor.scenes.getActiveScene().tracks,
						selectedElements: [ref],
					}),
					side,
					deltaTime: subMediaTime({ a: toFrame({ editor, value }), b: edge }),
					fps,
				});
				editor.timeline.updateElements({ updates });
			}
			return answerWithOne({ editor, id });
		},
	}),
	defineCommand({
		name: "elements.split",
		description:
			"Cuts elements in two at a time. Can also keep only one side of the cut.",
		params: z.strictObject({
			elements: elementIds,
			time: seconds,
			keep: z.enum(["both", "left", "right"]).default("both"),
		}),
		run: ({ editor }, { elements, time, keep }) => {
			const splitTime = toFrame({ editor, value: time });
			const found = findElements({ editor, ids: elements });
			for (const { element } of found) {
				if (
					splitTime <= element.startTime ||
					splitTime >= element.startTime + element.duration
				) {
					throw new CommandError(`"${element.name}" isn't playing at ${time} s`);
				}
			}
			const right = editor.timeline.splitElements({
				elements: found.map(({ ref }) => ref),
				splitTime,
				retainSide: keep,
			});
			return answerWith({
				editor,
				ids: [
					...(keep === "right" ? [] : elements),
					...right.map(({ elementId }) => elementId),
				],
			});
		},
	}),
	defineCommand({
		name: "elements.delete",
		description:
			"Deletes elements. What comes after stays in place, unless the user has ripple editing on.",
		params: z.strictObject({ elements: elementIds }),
		run: ({ editor }, { elements }) => {
			editor.timeline.deleteElements({
				elements: findElements({ editor, ids: elements }).map(({ ref }) => ref),
			});
			return { deleted: elements };
		},
	}),
	defineCommand({
		name: "elements.duplicate",
		description: "Copies elements onto tracks of their own.",
		params: z.strictObject({ elements: elementIds }),
		run: ({ editor }, { elements }) =>
			answerWith({
				editor,
				ids: editor.timeline
					.duplicateElements({
						elements: findElements({ editor, ids: elements }).map(
							({ ref }) => ref,
						),
					})
					.map(({ elementId }) => elementId),
			}),
	}),
	defineCommand({
		name: "elements.copyStyle",
		description:
			"Gives elements the look of another one: its settings, effects and keyframes, as far as they have them too.",
		params: z.strictObject({ from: z.string(), to: elementIds }),
		run: ({ editor }, { from, to }) => {
			const style = getLayerStyle(findElement({ editor, id: from }).element);
			if (!style) throw new CommandError(`"${from}" has no look to copy`);
			editor.timeline.updateElements({
				updates: findElements({ editor, ids: to }).map(({ ref, element }) => {
					const patch = buildLayerStylePatch({ element, style });
					if (!patch) throw new CommandError(`"${element.name}" can't be styled`);
					return { ...ref, patch };
				}),
			});
			return answerWith({ editor, ids: to });
		},
	}),
	defineCommand({
		name: "elements.setParent",
		description:
			"Makes elements follow another one as it moves, turns and scales, or stop following with null. They stay where they are at the playhead.",
		params: z.strictObject({
			elements: elementIds,
			parent: z.string().nullable(),
		}),
		run: ({ editor }, { elements, parent }) => {
			const found = findElements({ editor, ids: elements });
			if (parent) findElement({ editor, id: parent });
			setLayerParent({
				editor,
				elements: found.map(({ ref }) => ref),
				parentId: parent,
			});
			for (const { element } of findElements({ editor, ids: elements })) {
				if ((element.link?.parentId ?? null) !== parent) {
					throw new CommandError(
						`"${element.name}" can't follow that element. Sounds can't follow, and two elements can't follow each other.`,
					);
				}
			}
			return answerWith({ editor, ids: elements });
		},
	}),
	defineCommand({
		name: "elements.addNull",
		description:
			"Adds an invisible layer in the middle of elements and makes them follow it, to move them together.",
		params: z.strictObject({ elements: elementIds }),
		run: ({ editor }, { elements }) => {
			const found = findElements({ editor, ids: elements });
			if (!found.some(({ element }) => isVisualElement(element))) {
				throw new CommandError("Sounds can't follow a null");
			}
			const before = new Set(
				openTracks(editor).flatMap((track) => track.elements.map(({ id }) => id)),
			);
			addNullForLayers({ editor, elements: found.map(({ ref }) => ref) });
			const id = openTracks(editor)
				.flatMap((track) => track.elements.map((element) => element.id))
				.find((item) => !before.has(item));
			if (!id) throw new CommandError("The null couldn't be added");
			return answerWithOne({ editor, id });
		},
	}),
	defineCommand({
		name: "elements.addCamera",
		description:
			"Adds a 3D camera for the whole timeline, or finds the one that is there. Elements get depth with transform.positionZ, transform.rotateX and transform.rotateY.",
		params: z.strictObject({}),
		run: ({ editor }) => {
			addCamera({ editor });
			const camera = editor.selection
				.getSelectedElements()
				.map(({ elementId }) => findElement({ editor, id: elementId }).element)
				.find(isCamera);
			if (!camera) throw new CommandError("The camera couldn't be added");
			return answerWithOne({ editor, id: camera.id });
		},
	}),
];
