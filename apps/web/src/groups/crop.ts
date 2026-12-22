import { splitAnimationsAtTime } from "@/animation";
import { carryEffects } from "@/effects/clock";
import { getSourceSpanAtClipTime, splitRetimeAtClipTime } from "@/retime";
import { isRetimableElement, type TimelineElement } from "@/timeline";
import { roundMediaTime, type MediaTime } from "@/wasm";

/** The part of an element between two moments, or null when nothing is left. */
export function cropElement({
	element,
	from,
	to,
}: {
	element: TimelineElement;
	from: number;
	to: number;
}): TimelineElement | null {
	const start = Math.max(from, element.startTime);
	const end = Math.min(to, element.startTime + element.duration);
	if (end <= start) return null;
	let next = element;

	const spanUntil = (clipTime: number) =>
		roundMediaTime({
			time: getSourceSpanAtClipTime({
				clipTime,
				retime: isRetimableElement(next) ? next.retime : undefined,
			}),
		});
	const cutAt = (clipTime: number, side: "left" | "right") => {
		const retime = splitRetimeAtClipTime({
			retime: isRetimableElement(next) ? next.retime : undefined,
			splitClipTime: clipTime,
		})[side];
		const animations = splitAnimationsAtTime({
			animations: next.animations,
			splitTime: clipTime as MediaTime,
			shouldIncludeSplitBoundary: true,
		})[`${side}Animations`];
		return { animations, ...(retime ? { retime } : {}) };
	};

	const cutFromStart = start - element.startTime;
	if (cutFromStart > 0) {
		next = {
			...next,
			...cutAt(cutFromStart, "right"),
			...carryEffects({ element: next, splitTime: cutFromStart }),
			...("transitionIn" in next ? { transitionIn: undefined } : {}),
			params: { ...next.params, ...("fadeIn" in next.params && { fadeIn: 0 }) },
			startTime: start as MediaTime,
			duration: (next.duration - cutFromStart) as MediaTime,
			trimStart: (next.trimStart + spanUntil(cutFromStart)) as MediaTime,
		} as TimelineElement;
	}
	const length = end - start;
	if (length < next.duration) {
		next = {
			...next,
			...cutAt(length, "left"),
			params: { ...next.params, ...("fadeOut" in next.params && { fadeOut: 0 }) },
			duration: length as MediaTime,
			trimEnd: (next.trimEnd +
				spanUntil(next.duration) -
				spanUntil(length)) as MediaTime,
		} as TimelineElement;
	}
	return next;
}

/** The layers of a group on the timeline the group is on, cut to what the group shows. */
export function placeOnOuterTimeline({
	element,
	group,
}: {
	element: TimelineElement;
	group: Pick<TimelineElement, "startTime" | "trimStart" | "duration">;
}): TimelineElement | null {
	return cropElement({
		element: {
			...element,
			startTime: (element.startTime -
				group.trimStart +
				group.startTime) as MediaTime,
		},
		from: group.startTime,
		to: group.startTime + group.duration,
	});
}
