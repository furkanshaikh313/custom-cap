import type { TimelineElement } from "@/timeline";
import { getTransitionDefinition } from "./definitions";
import type { TransitionModulation, TransitionWindow } from "./types";

/** Clips closer than this (in ticks) count as touching. */
export const ADJACENCY_TOLERANCE_TICKS = 1000;
export const DEFAULT_TRANSITION_DURATION_TICKS = 60_000; // 0.5 s at 120k ticks/s

export const IDENTITY_MODULATION: TransitionModulation = {
	opacity: 1,
	translateX: 0,
	translateY: 0,
	scale: 1,
	rotate: 0,
	effectPasses: [],
};

type TransitionableElement = Pick<TimelineElement, "id" | "startTime" | "duration"> & {
	transitionIn?: { type: string; duration: number };
};

/**
 * Finds the transition windows for every element on one track. A transition on
 * element B is centred on B's start. The clip that ends there (if any) gets an
 * "out" window, B gets an "in" window. Half-lengths are clamped so a transition
 * never exceeds half of either clip.
 */
export function computeTrackTransitionWindows(
	elements: TransitionableElement[],
): Map<string, TransitionWindow[]> {
	const windows = new Map<string, TransitionWindow[]>();
	const push = (id: string, window: TransitionWindow) => {
		windows.set(id, [...(windows.get(id) ?? []), window]);
	};
	const sorted = [...elements].sort((a, b) => a.startTime - b.startTime);

	for (const incoming of sorted) {
		const transition = incoming.transitionIn;
		if (!transition || !getTransitionDefinition(transition.type)) continue;

		const cut = incoming.startTime;
		const outgoing = sorted.find(
			(candidate) =>
				candidate.id !== incoming.id &&
				Math.abs(candidate.startTime + candidate.duration - cut) <= ADJACENCY_TOLERANCE_TICKS,
		);
		let half = transition.duration / 2;
		half = Math.min(half, incoming.duration / 2);
		if (outgoing) half = Math.min(half, outgoing.duration / 2);
		if (half <= 0) continue;

		const window = { type: transition.type, start: cut - half, end: cut + half };
		push(incoming.id, { ...window, role: "in" });
		if (outgoing) push(outgoing.id, { ...window, role: "out" });
	}

	return windows;
}

/** The time range in which a clip must render, including transition overhangs. */
export function getRenderRange({
	start,
	duration,
	windows,
}: {
	start: number;
	duration: number;
	windows?: TransitionWindow[];
}): { start: number; end: number } {
	let rangeStart = start;
	let rangeEnd = start + duration;
	for (const window of windows ?? []) {
		rangeStart = Math.min(rangeStart, window.start);
		rangeEnd = Math.max(rangeEnd, window.end);
	}
	return { start: rangeStart, end: rangeEnd };
}

/** Combines the modulation of every transition window active at `time`. */
export function resolveTransitionModulation({
	windows,
	time,
	width,
	height,
}: {
	windows?: TransitionWindow[];
	time: number;
	width: number;
	height: number;
}): TransitionModulation | null {
	let result: TransitionModulation | null = null;
	for (const window of windows ?? []) {
		if (time < window.start || time >= window.end) continue;
		const definition = getTransitionDefinition(window.type);
		if (!definition) continue;
		const progress = (time - window.start) / (window.end - window.start);
		const partial = definition.modulate({ role: window.role, progress, width, height });
		const base: TransitionModulation = result ?? IDENTITY_MODULATION;
		result = {
			opacity: base.opacity * (partial.opacity ?? 1),
			translateX: base.translateX + (partial.translateX ?? 0),
			translateY: base.translateY + (partial.translateY ?? 0),
			scale: base.scale * (partial.scale ?? 1),
			rotate: base.rotate + (partial.rotate ?? 0),
			effectPasses: [...base.effectPasses, ...(partial.effectPasses ?? [])],
		};
	}
	return result;
}
