import type { EditorCore } from "@/core";
import {
	getElementKeyframes,
	getKeyframeAtTime,
	resolveAnimationPathValueAtTime,
} from "@/animation";
import { buildEffectParamPath } from "@/animation/effect-param-channel";
import {
	collectKeyframeTimes,
	findAdjacentKeyframeTime,
	planKeyframeGroupToggle,
	type KeyframeGroupEntry,
} from "@/animation/keyframe-navigation";
import { effectsRegistry } from "@/effects";
import type { Effect } from "@/effects/types";
import type { ParamValue } from "@/params";
import { getElementParams, readElementParamValue } from "@/params/registry";
import type { TimelineElement } from "@/timeline";
import { mediaTime, type MediaTime } from "@/wasm";

export type ParamKeyframeEntry = KeyframeGroupEntry<ParamValue>;

/** Keyframable element params (transform, opacity, volume, text...) at the playhead. */
export function buildElementParamEntries({
	element,
	localTime,
	paramKeys,
}: {
	element: TimelineElement;
	localTime: number;
	paramKeys?: readonly string[];
}): ParamKeyframeEntry[] {
	return getElementParams({ element })
		.filter(
			(param) =>
				param.keyframable !== false &&
				(!paramKeys || paramKeys.includes(param.key)),
		)
		.flatMap((param) => {
			const baseValue = readElementParamValue({ element, param });
			if (baseValue === null) return [];
			return [
				{
					propertyPath: param.key,
					value: resolveAnimationPathValueAtTime({
						animations: element.animations,
						propertyPath: param.key,
						localTime,
						fallbackValue: baseValue,
					}),
					keyframeIdAtTime:
						getKeyframeAtTime({
							animations: element.animations,
							propertyPath: param.key,
							time: localTime,
						})?.id ?? null,
				},
			];
		});
}

/** Keyframable params of one clip effect at the playhead. */
export function buildEffectParamEntries({
	element,
	effect,
	localTime,
}: {
	element: TimelineElement;
	effect: Effect;
	localTime: number;
}): ParamKeyframeEntry[] {
	if (!effectsRegistry.has(effect.type)) return [];
	const definition = effectsRegistry.get(effect.type);
	return definition.params
		.filter((param) => param.keyframable !== false)
		.map((param) => {
			const propertyPath = buildEffectParamPath({
				effectId: effect.id,
				paramKey: param.key,
			});
			return {
				propertyPath,
				value: resolveAnimationPathValueAtTime({
					animations: element.animations,
					propertyPath,
					localTime,
					fallbackValue: effect.params[param.key] ?? param.default,
				}),
				keyframeIdAtTime:
					getKeyframeAtTime({
						animations: element.animations,
						propertyPath,
						time: localTime,
					})?.id ?? null,
			};
		});
}

/** Keys every entry at the playhead, or removes the keyframes there if any exist. */
export function toggleKeyframeGroup({
	editor,
	trackId,
	elementId,
	entries,
	localTime,
}: {
	editor: EditorCore;
	trackId: string;
	elementId: string;
	entries: ParamKeyframeEntry[];
	localTime: MediaTime;
}): "added" | "removed" | "none" {
	const plan = planKeyframeGroupToggle({ entries });
	if (plan.kind === "remove") {
		editor.timeline.removeKeyframes({
			keyframes: plan.entries.map((entry) => ({
				trackId,
				elementId,
				propertyPath: entry.propertyPath,
				keyframeId: entry.keyframeIdAtTime,
			})),
		});
		return "removed";
	}
	if (plan.kind === "add") {
		editor.timeline.upsertKeyframes({
			keyframes: plan.entries.map((entry) => ({
				trackId,
				elementId,
				propertyPath: entry.propertyPath,
				time: localTime,
				value: entry.value,
			})),
		});
		return "added";
	}
	return "none";
}

/** Timeline times of the element's keyframes (optionally limited to some paths). */
export function getElementKeyframeTimelineTimes({
	element,
	paths,
}: {
	element: TimelineElement;
	paths?: readonly string[];
}): number[] {
	return collectKeyframeTimes({
		keyframes: getElementKeyframes({ animations: element.animations }),
		paths,
	})
		.filter((time) => time >= 0 && time <= element.duration)
		.map((time) => element.startTime + time);
}

/** Moves the playhead to the previous/next keyframe among the given elements. */
export function seekToAdjacentKeyframe({
	editor,
	elements,
	direction,
	paths,
}: {
	editor: EditorCore;
	elements: readonly TimelineElement[];
	direction: "previous" | "next";
	paths?: readonly string[];
}): boolean {
	const times = [
		...new Set(
			elements.flatMap((element) =>
				getElementKeyframeTimelineTimes({ element, paths }),
			),
		),
	].sort((a, b) => a - b);
	const target = findAdjacentKeyframeTime({
		times,
		current: editor.playback.getCurrentTime(),
		direction,
		tolerance: 1,
	});
	if (target === null) return false;
	editor.playback.seek({ time: mediaTime({ ticks: target }) });
	return true;
}
