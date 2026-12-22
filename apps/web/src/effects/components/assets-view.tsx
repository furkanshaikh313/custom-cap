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

function EffectPreviewCanvas({
	effectType,
	isAnimated,
}: {
	effectType: string;
	isAnimated: boolean;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const render = (time?: number) => {
			if (canvasRef.current) {
				effectPreviewService.renderPreview({
					effectType,
					params: {},
					targetCanvas: canvasRef.current,
					time,
				});
			}
		};

		render();
		const stopListening = effectPreviewService.onPreviewImageReady({
			callback: () => render(),
		});
		const canvas = canvasRef.current;
		if (!isAnimated || !canvas) return stopListening;

		let frame = 0;
		const stop = () => {
			cancelAnimationFrame(frame);
			frame = 0;
		};
		const play = () => {
			stop();
			const startedAt = performance.now();
			const next = (now: number) => {
				render(Math.max(0, now - startedAt) / 1000);
				frame = requestAnimationFrame(next);
			};
			frame = requestAnimationFrame(next);
		};
		const rest = () => {
			stop();
			render();
		};
		canvas.addEventListener("pointerenter", play);
		canvas.addEventListener("pointerleave", rest);
		return () => {
			stop();
			stopListening();
			canvas.removeEventListener("pointerenter", play);
			canvas.removeEventListener("pointerleave", rest);
		};
	}, [effectType, isAnimated]);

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

	const preview = (
		<EffectPreviewCanvas
			effectType={effect.type}
			isAnimated={effect.isAnimated ?? false}
		/>
	);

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
