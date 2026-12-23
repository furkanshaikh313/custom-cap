import { z } from "zod";
import { getElementKeyframes, getKeyframeAtTime } from "@/animation";
import { SEGMENT_EASINGS, type SegmentEasing } from "@/animation/easing";
import type { NormalizedCubicBezier } from "@/animation/types";
import type { EditorCore } from "@/core";
import type { ParamValue } from "@/params";
import {
	buildConstantRetime,
	getCurveAverageRate,
	getVisibleSourceSpan,
	MAX_CURVE_RATE,
	MAX_RETIME_RATE,
	MIN_CURVE_RATE,
	MIN_RETIME_RATE,
	normalizeCurvePoints,
	SPEED_CURVE_PRESETS,
} from "@/retime";
import { isRetimableElement, type TimelineElement } from "@/timeline";
import { resolveAnimationTarget } from "@/timeline/animation-targets";
import { BUILTIN_PRESETS } from "@/timeline/components/graph-editor/easing-presets";
import {
	buildGraphEditorCurvePatches,
	buildSegmentEasingPatches,
	resolveGraphEditorSelectionState,
} from "@/timeline/components/graph-editor/session";
import { roundFrameTime, type MediaTime } from "@/wasm";
import { CommandError, defineCommand } from "../command";
import { answerWithOne, describeElementFully } from "../describe";
import { findElement, pickById, type FoundElement } from "../lookup";
import { seconds, toSeconds, toTicks } from "../time";

const easingSchema = z.union([
	z.enum(["hold", ...BUILTIN_PRESETS.map(({ id }) => id)]),
	z
		.tuple([z.number(), z.number(), z.number(), z.number()])
		.describe("A cubic bezier curve, as in CSS"),
	z.strictObject({
		type: z.enum(SEGMENT_EASINGS.map(({ type }) => type)),
		amount: z.number().optional(),
	}),
]);
type Easing = z.output<typeof easingSchema>;

/** Settings of shapes are kept under another name than those of elements. */
function resolveProperty({
	element,
	property,
}: {
	element: TimelineElement;
	property: string;
}) {
	for (const path of [property, `params.${property}`]) {
		const target = resolveAnimationTarget({ element, path });
		if (target) return { path, target };
	}
	throw new CommandError(
		`"${property}" of "${element.name}" can't have keyframes. catalog.list with kind "settings" shows which can. For an effect's setting use "effects.<effect id>.params.<key>".`,
	);
}

function toSegmentEasing({
	type,
	amount,
}: {
	type: SegmentEasing["type"];
	amount?: number;
}): SegmentEasing {
	const definition = SEGMENT_EASINGS.find((item) => item.type === type);
	if (!definition) throw new CommandError(`There is no easing "${type}"`);
	return {
		type,
		amount: Math.min(
			definition.max,
			Math.max(definition.min, amount ?? definition.default),
		),
	};
}

/** Eases the way from a keyframe to the next one. */
function ease({
	editor,
	found: { ref, element },
	path,
	time,
	easing,
}: {
	editor: EditorCore;
	found: FoundElement;
	path: string;
	time: MediaTime;
	easing: Easing;
}) {
	const keyframe = getKeyframeAtTime({
		animations: element.animations,
		propertyPath: path,
		time,
	});
	if (!keyframe) return;
	const state = resolveGraphEditorSelectionState({
		tracks: editor.scenes.getActiveScene().tracks,
		selectedKeyframes: [{ ...ref, propertyPath: path, keyframeId: keyframe.id }],
	});
	// The last keyframe has nothing to ease towards, and equal values no change.
	if (state.status !== "ready") return;
	const curve: NormalizedCubicBezier | undefined =
		typeof easing === "string"
			? BUILTIN_PRESETS.find(({ id }) => id === easing)?.value
			: Array.isArray(easing)
				? easing
				: undefined;
	const keyframes = state.segments.flatMap((segment) => {
		const build = (context: (typeof segment.allContexts)[number]) =>
			curve
				? buildGraphEditorCurvePatches({
						context: segment.context,
						cubicBezier: curve,
						referenceSpanValue: segment.referenceSpanValue,
					})
				: buildSegmentEasingPatches({
						context,
						easing: toSegmentEasing(easing as SegmentEasing),
					});
		return segment.allContexts.flatMap((context) =>
			(build(context) ?? []).map(({ keyframeId, patch }) => ({
				...ref,
				propertyPath: segment.propertyPath,
				componentKey: context.componentKey,
				keyframeId,
				patch,
			})),
		);
	});
	editor.timeline.updateKeyframeCurves({ keyframes });
}

export const motionCommands = [
	defineCommand({
		name: "keyframes.set",
		description:
			"Adds keyframes to an element, or changes the ones at those times. Times count from the element's start. Easing is for the way to the next keyframe.",
		params: z.strictObject({
			element: z.string(),
			keyframes: z
				.array(
					z.strictObject({
						property: z
							.string()
							.describe(
								'A setting, such as "transform.positionX" or "opacity". For an effect\'s setting: "effects.<effect id>.params.<key>"',
							),
						time: seconds,
						value: z.union([z.number(), z.string(), z.boolean()]),
						easing: easingSchema.optional(),
					}),
				)
				.min(1),
		}),
		run: ({ editor }, { element: id, keyframes }) => {
			const { ref, element } = findElement({ editor, id });
			const { fps } = editor.project.getActive().settings;
			const planned = keyframes.map(({ property, time, value, easing }) => {
				const { path, target } = resolveProperty({ element, property });
				if (toTicks(time) > element.duration) {
					throw new CommandError(
						`"${element.name}" is only ${toSeconds(element.duration)} s long`,
					);
				}
				const read = target.coerceValue({ value });
				if (read === null) {
					throw new CommandError(
						`"${property}" can't be ${JSON.stringify(value)}`,
					);
				}
				return {
					path,
					time: Math.min(
						element.duration,
						roundFrameTime({ time: toTicks(time), fps }),
					) as MediaTime,
					value: read as ParamValue,
					easing,
				};
			});
			editor.timeline.upsertKeyframes({
				keyframes: planned.map(({ path, time, value, easing }) => ({
					...ref,
					propertyPath: path,
					time,
					value,
					...(easing ? { interpolation: easing === "hold" ? "hold" : "linear" } : {}),
				})),
			});
			for (const { path, time, easing } of planned) {
				if (!easing || easing === "hold") continue;
				ease({ editor, found: findElement({ editor, id }), path, time, easing });
			}
			return {
				element: describeElementFully(findElement({ editor, id }).element),
			};
		},
	}),
	defineCommand({
		name: "keyframes.remove",
		description:
			"Removes keyframes from an element: of one property or all, at one time or all. A property without keyframes left keeps the value it has at the playhead.",
		params: z.strictObject({
			element: z.string(),
			property: z.string().optional(),
			time: seconds.optional(),
		}),
		run: ({ editor }, { element: id, property, time }) => {
			const { ref, element } = findElement({ editor, id });
			const path = property && resolveProperty({ element, property }).path;
			const frame =
				time !== undefined &&
				roundFrameTime({
					time: toTicks(time),
					fps: editor.project.getActive().settings.fps,
				});
			const matches = getElementKeyframes({
				animations: element.animations,
			}).filter(
				(keyframe) =>
					(!path || keyframe.propertyPath === path) &&
					(frame === false || keyframe.time === frame),
			);
			if (matches.length === 0) {
				throw new CommandError("There are no such keyframes");
			}
			editor.timeline.removeKeyframes({
				keyframes: matches.map(({ propertyPath, id: keyframeId }) => ({
					...ref,
					propertyPath,
					keyframeId,
				})),
			});
			return {
				removed: matches.length,
				element: describeElementFully(findElement({ editor, id }).element),
			};
		},
	}),
	defineCommand({
		name: "elements.setSpeed",
		description:
			"Changes how fast a video or sound plays, evenly or along a curve. Later elements on the track make room when it gets longer. Speed 1 brings back the original.",
		params: z.strictObject({
			element: z.string(),
			speed: z.number().min(MIN_RETIME_RATE).max(MAX_RETIME_RATE).optional(),
			keepPitch: z.boolean().default(false),
			curve: z
				.union([
					z.string().describe('A preset. catalog.list with kind "speedCurves" lists them'),
					z
						.array(
							z.strictObject({
								x: z.number().min(0).max(1).describe("Place in the clip, 0 to 1"),
								speed: z.number().min(MIN_CURVE_RATE).max(MAX_CURVE_RATE),
							}),
						)
						.min(2),
				])
				.optional(),
		}),
		run: ({ editor }, { element: id, speed, keepPitch, curve }) => {
			const { ref, element } = findElement({ editor, id });
			if (!isRetimableElement(element)) {
				throw new CommandError("Only videos and sounds have a speed");
			}
			if ((speed === undefined) === (curve === undefined)) {
				throw new CommandError("Give either a speed or a curve");
			}
			if (curve === undefined) {
				editor.timeline.updateElementRetime({
					...ref,
					retime:
						speed === 1
							? undefined
							: buildConstantRetime({
									rate: speed ?? 1,
									maintainPitch: keepPitch,
								}),
				});
				return answerWithOne({ editor, id });
			}
			const preset =
				typeof curve === "string"
					? pickById({
							items: SPEED_CURVE_PRESETS,
							id: curve,
							getId: (item) => item.id,
							what: "speed curve",
							listedBy: 'catalog.list with kind "speedCurves"',
						})
					: undefined;
			const points = normalizeCurvePoints(
				preset?.points ??
					(curve as { x: number; speed: number }[]).map((point) => ({
						x: point.x,
						rate: point.speed,
					})),
			);
			editor.timeline.updateElementRetime({
				...ref,
				retime: {
					rate: getCurveAverageRate(points),
					maintainPitch: false,
					curve: {
						points,
						sourceSpan: getVisibleSourceSpan({
							duration: element.duration,
							trimStart: element.trimStart,
							trimEnd: element.trimEnd,
							sourceDuration: element.sourceDuration,
							retime: element.retime,
						}),
						...(preset ? { preset: preset.id } : {}),
					},
				},
			});
			return answerWithOne({ editor, id });
		},
	}),
];
