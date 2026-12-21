/**
 * Helpers for jumping between keyframes and keying several properties at
 * once. Pure functions: no editor or WASM imports.
 */

/** Sorted, de-duplicated keyframe times (clip-local) for the given paths. */
export function collectKeyframeTimes({
	keyframes,
	paths,
}: {
	keyframes: ReadonlyArray<{ propertyPath: string; time: number }>;
	/** Limit to these property paths; all paths when omitted. */
	paths?: ReadonlyArray<string>;
}): number[] {
	const allowed = paths ? new Set(paths) : null;
	const times = new Set<number>();
	for (const keyframe of keyframes) {
		if (allowed && !allowed.has(keyframe.propertyPath)) continue;
		times.add(keyframe.time);
	}
	return [...times].sort((a, b) => a - b);
}

/**
 * The nearest keyframe time strictly before or after `current`.
 * `tolerance` ignores keyframes within that distance of the playhead,
 * so pressing "next" while parked on a keyframe moves to the following one.
 */
export function findAdjacentKeyframeTime({
	times,
	current,
	direction,
	tolerance = 0,
}: {
	times: ReadonlyArray<number>;
	current: number;
	direction: "previous" | "next";
	tolerance?: number;
}): number | null {
	if (direction === "next") {
		for (const time of times) {
			if (time > current + tolerance) return time;
		}
		return null;
	}
	for (let index = times.length - 1; index >= 0; index--) {
		if (times[index] < current - tolerance) return times[index];
	}
	return null;
}

export interface KeyframeGroupEntry<TValue> {
	propertyPath: string;
	value: TValue;
	/** Id of the keyframe on this path at the playhead, if any. */
	keyframeIdAtTime: string | null;
}

export type KeyframeGroupToggle<TValue> =
	| { kind: "remove"; entries: Array<KeyframeGroupEntry<TValue> & { keyframeIdAtTime: string }> }
	| { kind: "add"; entries: Array<KeyframeGroupEntry<TValue>> }
	| { kind: "none" };

/**
 * What the group keyframe button does (CapCut behaviour): if every property
 * is keyed at the playhead it removes those keyframes; otherwise it keys the
 * properties that are not keyed yet, at their current values.
 */
export function planKeyframeGroupToggle<TValue>({
	entries,
}: {
	entries: ReadonlyArray<KeyframeGroupEntry<TValue>>;
}): KeyframeGroupToggle<TValue> {
	if (entries.length === 0) return { kind: "none" };
	const keyed = entries.filter(
		(entry): entry is KeyframeGroupEntry<TValue> & { keyframeIdAtTime: string } =>
			entry.keyframeIdAtTime !== null,
	);
	if (keyed.length === entries.length) return { kind: "remove", entries: keyed };
	return {
		kind: "add",
		entries: entries.filter((entry) => entry.keyframeIdAtTime === null),
	};
}
