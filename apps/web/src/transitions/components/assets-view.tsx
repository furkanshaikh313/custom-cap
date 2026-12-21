"use client";

import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { useEditor } from "@/editor/use-editor";
import { TRANSITION_DEFINITIONS } from "@/transitions/definitions";
import { findTargetCut } from "@/transitions/cuts";
import { DEFAULT_TRANSITION_DURATION_TICKS } from "@/transitions/resolve";
import type { TransitionDefinition } from "@/transitions/types";
import { TransitionPreview } from "./transition-preview";

export function TransitionsView() {
	const groups = Array.from(
		TRANSITION_DEFINITIONS.reduce((map, definition) => {
			map.set(definition.group, [...(map.get(definition.group) ?? []), definition]);
			return map;
		}, new Map<string, TransitionDefinition[]>()),
	);

	return (
		<PanelView title="Transitions">
			{groups.map(([group, items]) => (
				<div key={group} className="mb-4">
					<div className="text-muted-foreground mb-2 text-xs font-medium">{group}</div>
					<div
						className="grid gap-2"
						style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}
					>
						{items.map((definition) => (
							<TransitionItem key={definition.type} definition={definition} />
						))}
					</div>
				</div>
			))}
		</PanelView>
	);
}

function TransitionItem({ definition }: { definition: TransitionDefinition }) {
	const editor = useEditor();

	const handleApply = () => {
		const scene = editor.scenes.getActiveSceneOrNull();
		if (!scene) return;
		const cut = findTargetCut({
			tracks: scene.tracks,
			time: editor.playback.getCurrentTime(),
			selectedElementIds: editor.selection
				.getSelectedElements()
				.map((ref) => ref.elementId),
		});
		if (!cut) {
			toast("Place two clips next to each other to add a transition.");
			return;
		}
		editor.timeline.updateElements({
			updates: [
				{
					trackId: cut.trackId,
					elementId: cut.incomingElementId,
					patch: {
						transitionIn: {
							type: definition.type,
							duration: Math.min(DEFAULT_TRANSITION_DURATION_TICKS, cut.maxDuration),
						},
					},
				},
			],
		});
	};

	return (
		<button
			type="button"
			onClick={handleApply}
			title={`Add ${definition.name} at the nearest cut`}
			className="group flex flex-col gap-1 text-left"
		>
			<div className="bg-muted aspect-video w-full overflow-hidden rounded-md ring-primary group-hover:ring-2">
				<TransitionPreview type={definition.type} />
			</div>
			<span className="truncate text-xs">{definition.name}</span>
		</button>
	);
}
