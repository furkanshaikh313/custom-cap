"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { effectsRegistry } from "@/effects";
import { generateUUID } from "@/utils/id";
import { useEditor } from "@/editor/use-editor";
import { isVisualElement, type VisualElement } from "@/timeline";
import type { Effect } from "@/effects/types";
import {
	deleteAdjustPreset,
	loadAdjustPresets,
	onAdjustPresetsChange,
	saveAdjustPreset,
	type AdjustPreset,
} from "@/effects/color-tools/presets";

const isAdjustment = (effect: Effect) =>
	effectsRegistry.has(effect.type) && effectsRegistry.get(effect.type).category === "adjustment";

/** Replaces a clip's adjustment effects with `adjustments`, keeping its other effects in place. */
function withAdjustments(
	element: VisualElement,
	adjustments: Array<Pick<Effect, "type" | "params"> & { enabled?: boolean }>,
): Effect[] {
	const others = (element.effects ?? []).filter((effect) => !isAdjustment(effect));
	return [
		...others,
		...adjustments.map((effect) => ({
			id: generateUUID(),
			type: effect.type,
			params: { ...effect.params },
			enabled: effect.enabled ?? true,
		})),
	];
}

/**
 * CapCut's Adjust footer: "Save as preset" and "Apply to all", plus a list of
 * saved presets. Shown when the clip has any adjustment-category effect.
 */
export function AdjustPresetBar({ element, trackId }: { element: VisualElement; trackId: string }) {
	const editor = useEditor();
	const [presets, setPresets] = useState<AdjustPreset[]>([]);
	const [naming, setNaming] = useState(false);
	const [name, setName] = useState("");
	useEffect(() => {
		setPresets(loadAdjustPresets());
		return onAdjustPresetsChange(() => setPresets(loadAdjustPresets()));
	}, []);

	const adjustments = (element.effects ?? []).filter(isAdjustment);
	if (adjustments.length === 0 && presets.length === 0) return null;

	const save = () => {
		const trimmed = name.trim();
		if (!trimmed) return;
		saveAdjustPreset({
			id: generateUUID(),
			name: trimmed,
			effects: adjustments.map(({ type, params, enabled }) => ({ type, params, enabled })),
		});
		setNaming(false);
		setName("");
		toast.success(`Saved preset "${trimmed}"`);
	};

	const applyPreset = (preset: AdjustPreset) => {
		editor.timeline.updateElements({
			updates: [
				{
					trackId,
					elementId: element.id,
					patch: { effects: withAdjustments(element, preset.effects.filter((e) => effectsRegistry.has(e.type))) },
				},
			],
		});
	};

	const applyToAll = () => {
		const tracks = editor.scenes.getActiveScene().tracks;
		const updates = [tracks.main, ...tracks.overlay].flatMap((track) =>
			track.elements
				.filter((candidate) => candidate.id !== element.id && isVisualElement(candidate))
				.map((candidate) => ({
					trackId: track.id,
					elementId: candidate.id,
					patch: { effects: withAdjustments(candidate as VisualElement, adjustments) },
				})),
		);
		if (updates.length === 0) return;
		editor.timeline.updateElements({ updates });
		toast.success(`Applied to ${updates.length} clip${updates.length === 1 ? "" : "s"}`);
	};

	return (
		<div className="mt-auto flex flex-col gap-2 border-t px-4 py-3" data-adjust-presets>
			{presets.length > 0 && (
				<div className="flex flex-wrap gap-1">
					{presets.map((preset) => (
						<span key={preset.id} className="bg-muted flex items-center rounded-md text-xs">
							<button
								type="button"
								className="px-2 py-1 hover:underline"
								title={`Apply "${preset.name}" to this clip`}
								data-adjust-preset={preset.name}
								onClick={() => applyPreset(preset)}
							>
								{preset.name}
							</button>
							<button
								type="button"
								className="text-muted-foreground hover:text-foreground pr-1.5"
								aria-label={`Delete preset ${preset.name}`}
								onClick={() => deleteAdjustPreset(preset.id)}
							>
								×
							</button>
						</span>
					))}
				</div>
			)}
			{naming ? (
				<form
					className="flex gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						save();
					}}
				>
					<Input
						autoFocus
						value={name}
						placeholder="Preset name"
						onChange={(event) => setName(event.target.value)}
						onKeyDown={(event) => event.key === "Escape" && setNaming(false)}
					/>
					<Button type="submit" size="sm" disabled={!name.trim()}>
						Save
					</Button>
				</form>
			) : (
				adjustments.length > 0 && (
					<div className="flex gap-2">
						<Button type="button" size="sm" variant="outline" className="flex-1" onClick={() => setNaming(true)}>
							Save as preset
						</Button>
						<Button type="button" size="sm" variant="outline" className="flex-1" onClick={applyToAll}>
							Apply to all
						</Button>
					</div>
				)
			)}
		</div>
	);
}
