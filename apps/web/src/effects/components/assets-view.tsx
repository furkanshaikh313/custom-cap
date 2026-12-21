"use client";

import { useEffect, useRef, useCallback } from "react";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { effectsRegistry, EFFECT_TARGET_ELEMENT_TYPES } from "@/effects";
import { effectPreviewService } from "@/services/renderer/effect-preview";
import { useEditor } from "@/editor/use-editor";
import { buildEffectElement } from "@/timeline/element-utils";
import type { EffectCategory, EffectDefinition } from "@/effects/types";

export function EffectsView() {
	return <EffectLibraryView title="Effects" category="effect" />;
}

export function FiltersView() {
	return <EffectLibraryView title="Filters" category="filter" />;
}

export function AdjustmentView() {
	return <EffectLibraryView title="Adjustment" category="adjustment" />;
}

function EffectLibraryView({
	title,
	category,
}: {
	title: string;
	category: EffectCategory;
}) {
	const effects = effectsRegistry
		.getAll()
		.filter((effect) => (effect.category ?? "effect") === category);
	const groups = groupEffects(effects);

	return (
		<PanelView title={title}>
			{groups.map(({ group, items }) => (
				<div key={group ?? "all"} className="mb-4">
					{group && (
						<div className="text-muted-foreground mb-2 text-xs font-medium">
							{group}
						</div>
					)}
					<EffectsGrid effects={items} />
				</div>
			))}
		</PanelView>
	);
}

function groupEffects(effects: EffectDefinition[]) {
	const groups: Array<{ group?: string; items: EffectDefinition[] }> = [];
	for (const effect of effects) {
		const existing = groups.find((entry) => entry.group === effect.group);
		if (existing) {
			existing.items.push(effect);
		} else {
			groups.push({ group: effect.group, items: [effect] });
		}
	}
	return groups;
}

function EffectsGrid({ effects }: { effects: EffectDefinition[] }) {
	return (
		<div
			className="grid gap-2"
			style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}
		>
			{effects.map((effect) => (
				<EffectItem key={effect.type} effect={effect} />
			))}
		</div>
	);
}

function EffectPreviewCanvas({ effectType }: { effectType: string }) {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const render = () => {
			if (canvasRef.current) {
				effectPreviewService.renderPreview({
					effectType,
					params: {},
					targetCanvas: canvasRef.current,
				});
			}
		};

		render();
		return effectPreviewService.onPreviewImageReady({ callback: render });
	}, [effectType]);

	return <canvas ref={canvasRef} className="size-full" />;
}

function EffectItem({ effect }: { effect: EffectDefinition }) {
	const editor = useEditor();

	const handleAddToTimeline = useCallback(() => {
		const currentTime = editor.playback.getCurrentTime();
		const element = buildEffectElement({
			effectType: effect.type,
			startTime: currentTime,
		});

		editor.timeline.insertElement({
			placement: { mode: "auto", trackType: "effect" },
			element,
		});
	}, [editor, effect.type]);

	const preview = <EffectPreviewCanvas effectType={effect.type} />;

	return (
		<DraggableItem
			name={effect.name}
			preview={preview}
			dragData={{
				id: effect.type,
				name: effect.name,
				type: "effect",
				effectType: effect.type,
				targetElementTypes: EFFECT_TARGET_ELEMENT_TYPES,
			}}
			onAddToTimeline={handleAddToTimeline}
			aspectRatio={1}
			isRounded
			variant="card"
			containerClassName="w-full"
		/>
	);
}
