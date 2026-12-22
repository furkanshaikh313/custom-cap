import type { EditorCore } from "@/core";
import type { NormalizedCubicBezier, SelectedKeyframeRef } from "@/animation/types";
import {
	buildGraphEditorCurvePatches,
	resolveGraphEditorSelectionState,
} from "@/timeline/components/graph-editor/session";
import {
	BUILTIN_PRESETS,
	PRESET_MATCH_TOLERANCE,
} from "@/timeline/components/graph-editor/easing-presets";

/** The four quick eases CapCut lists when you right-click a keyframe. */
export const QUICK_EASINGS = [
	{ id: "ease-in", label: "Ease in" },
	{ id: "ease-out", label: "Ease out" },
	{ id: "ease-in-out", label: "Easing" },
	{ id: "linear", label: "Linear" },
] as const;

export type QuickEasingId = (typeof QUICK_EASINGS)[number]["id"];

export function getQuickEasingCurve(id: QuickEasingId): NormalizedCubicBezier {
	const preset = BUILTIN_PRESETS.find((candidate) => candidate.id === id);
	if (!preset) throw new Error(`Unknown easing preset ${id}`);
	return preset.value;
}

/** Which quick ease (if any) the selected keyframes' outgoing curve matches. */
export function getSelectedQuickEasing({
	editor,
	selectedKeyframes,
}: {
	editor: EditorCore;
	selectedKeyframes: SelectedKeyframeRef[];
}): QuickEasingId | null {
	const state = resolveGraphEditorSelectionState({
		tracks: editor.scenes.getActiveScene().tracks,
		selectedKeyframes,
	});
	if (state.status !== "ready" || state.easing) return null;
	for (const easing of QUICK_EASINGS) {
		const curve = getQuickEasingCurve(easing.id);
		if (
			curve.every(
				(value, index) =>
					Math.abs(value - state.cubicBezier[index]) < PRESET_MATCH_TOLERANCE,
			)
		) {
			return easing.id;
		}
	}
	return null;
}

/**
 * Applies an ease to the segment after each selected keyframe (the same
 * thing the graph editor does when a preset is picked). Returns false when
 * the selection has no following keyframe to ease toward.
 */
export function applyEasingToSelectedKeyframes({
	editor,
	selectedKeyframes,
	cubicBezier,
}: {
	editor: EditorCore;
	selectedKeyframes: SelectedKeyframeRef[];
	cubicBezier: NormalizedCubicBezier;
}): boolean {
	const state = resolveGraphEditorSelectionState({
		tracks: editor.scenes.getActiveScene().tracks,
		selectedKeyframes,
	});
	if (state.status !== "ready") return false;
	const keyframes = state.segments.flatMap((segment) => {
		const patches = buildGraphEditorCurvePatches({
			context: segment.context,
			cubicBezier,
			referenceSpanValue: segment.referenceSpanValue,
		});
		if (!patches) return [];
		return segment.allContexts.flatMap((context) =>
			patches.map(({ keyframeId, patch }) => ({
				trackId: state.trackId,
				elementId: state.elementId,
				propertyPath: segment.propertyPath,
				componentKey: context.componentKey,
				keyframeId,
				patch,
			})),
		);
	});
	if (keyframes.length === 0) return false;
	editor.timeline.updateKeyframeCurves({ keyframes });
	return true;
}

/** Lets the keyframe context menu open the toolbar's graph editor ("Show all presets"). */
const graphEditorOpeners = new Set<() => void>();

export function onOpenGraphEditorRequest(listener: () => void): () => void {
	graphEditorOpeners.add(listener);
	return () => graphEditorOpeners.delete(listener);
}

export function requestOpenGraphEditor(): void {
	for (const listener of graphEditorOpeners) listener();
}
