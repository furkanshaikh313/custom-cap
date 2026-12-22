"use client";

import { useState } from "react";
import { isParamVisible, type ParamValue, type ParamValues } from "@/params";
import { ColorToolPanel, type ColorToolPanelProps } from "./color-tool-panels";
import { AdjustPresetBar } from "./adjust-preset-bar";
import type { Effect } from "@/effects/types";
import type { EffectElement, VisualElement } from "@/timeline";
import { effectsRegistry } from "@/effects";
import { useEditor } from "@/editor/use-editor";
import { useElementPreview } from "@/timeline/hooks/use-element-preview";
import { findTrackInSceneTracks } from "@/timeline";
import {
	Section,
	SectionContent,
	SectionHeader,
	SectionTitle,
	SectionFields,
} from "@/components/section";
import { PropertyParamField } from "@/components/editor/panels/properties/components/property-param-field";
import { Button } from "@/components/ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	Delete02Icon,
	ViewIcon,
	ViewOffSlashIcon,
	MagicWand05Icon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/utils/ui";
import { Separator } from "@/components/ui/separator";
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { resolveAnimationPathValueAtTime } from "@/animation";
import { buildEffectParamPath } from "@/animation/effect-param-channel";
import { useElementPlayhead } from "@/components/editor/panels/properties/hooks/use-element-playhead";
import { useKeyframedParamProperty } from "@/components/editor/panels/properties/hooks/use-keyframed-param-property";
import {
	KeyframeNavigator,
	useAdjacentKeyframes,
} from "@/keyframes/components/keyframe-navigator";
import { buildEffectParamEntries } from "@/keyframes/group";
import type { ParamDefinition } from "@/params";
import type { MediaTime } from "@/wasm";

interface ClipEffectKeyframeContext {
	element: VisualElement;
	trackId: string;
	localTime: MediaTime;
	isPlayheadWithinElementRange: boolean;
}

export function StandaloneEffectTab({
	element,
	trackId,
}: {
	element: EffectElement;
	trackId: string;
}) {
	const { renderElement, previewUpdates, commit } = useElementPreview({
		trackId,
		elementId: element.id,
		fallback: element,
	});

	const effect: Effect = {
		id: element.id,
		type: element.effectType,
		params: element.params,
		enabled: true,
	};

	const previewParam = (key: string) => (value: number | string | boolean) => {
		previewUpdates({
			params: { ...(renderElement as EffectElement).params, [key]: value },
		});
	};

	return (
		<div className="flex flex-col h-full">
			<div className="border-b px-3.5 h-11 shrink-0 flex items-center">
				<SectionTitle>Effect</SectionTitle>
			</div>
			<EffectSection
				effect={effect}
				renderParams={(renderElement as EffectElement).params}
				previewParam={previewParam}
				onCommit={commit}
			/>
		</div>
	);
}

export function ClipEffectsTab({
	element,
	trackId,
}: {
	element: VisualElement;
	trackId: string;
}) {
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const [dropIndex, setDropIndex] = useState<number | null>(null);
	const editor = useEditor();
	const { renderElement, previewUpdates, commit } = useElementPreview({
		trackId,
		elementId: element.id,
		fallback: element,
	});

	const effects: Effect[] = element.effects ?? [];
	const { localTime, isPlayheadWithinElementRange } = useElementPlayhead({
		startTime: element.startTime,
		duration: element.duration,
	});
	const keyframeContext: ClipEffectKeyframeContext = {
		element,
		trackId,
		localTime,
		isPlayheadWithinElementRange,
	};

	const getRenderParams = ({ effectId }: { effectId: string }): ParamValues => {
		return (
			(renderElement as VisualElement).effects?.find((ef) => ef.id === effectId)
				?.params ??
			effects.find((ef) => ef.id === effectId)?.params ??
			{}
		);
	};

	const buildPreviewParam =
		(effectId: string) =>
		(key: string) =>
		(value: number | string | boolean) => {
			const updatedEffects = (
				(renderElement as VisualElement).effects ?? []
			).map((existing) =>
				existing.id !== effectId
					? existing
					: { ...existing, params: { ...existing.params, [key]: value } },
			);
			previewUpdates({ effects: updatedEffects });
		};

	/** Reads effects fresh from the preview tracks, so several writes in one event stack up. */
	const currentEffects = (): Effect[] => {
		const tracks = editor.timeline.getPreviewTracks() ?? editor.scenes.getActiveScene().tracks;
		const live = findTrackInSceneTracks({ tracks, trackId })?.elements.find(
			(candidate) => candidate.id === element.id,
		) as VisualElement | undefined;
		return live?.effects ?? effects;
	};

	const buildPanelControls = (
		effectId: string,
	): Pick<ColorToolPanelProps, "setParams" | "previewEnabled" | "discardPreview"> => {
		let pending: Effect[] | null = null;
		const patchEffect = (patch: (effect: Effect) => Effect) => {
			const base = pending ?? currentEffects();
			pending = base.map((existing) => (existing.id === effectId ? patch(existing) : existing));
			previewUpdates({ effects: pending });
			queueMicrotask(() => {
				pending = null;
			});
		};
		return {
			setParams: (values, { commit: shouldCommit }) => {
				patchEffect((existing) => ({
					...existing,
					params: { ...existing.params, ...(values as Record<string, ParamValue>) },
				}));
				if (shouldCommit) commit();
			},
			previewEnabled: (enabled) => patchEffect((existing) => ({ ...existing, enabled })),
			discardPreview: () => editor.timeline.discardPreview(),
		};
	};

	const handleDragStart = ({ index }: { index: number }) => setDragIndex(index);

	const handleDragOver = ({
		event,
		index,
	}: {
		event: React.DragEvent;
		index: number;
	}) => {
		event.preventDefault();
		if (index !== dropIndex) setDropIndex(index);
	};

	const handleDrop = ({ toIndex }: { toIndex: number }) => {
		if (dragIndex !== null && dragIndex !== toIndex) {
			editor.timeline.reorderClipEffects({
				trackId,
				elementId: element.id,
				fromIndex: dragIndex,
				toIndex,
			});
		}
		setDragIndex(null);
		setDropIndex(null);
	};

	const handleDragEnd = () => {
		setDragIndex(null);
		setDropIndex(null);
	};

	return (
		<div className="flex flex-col h-full">
			<div className="border-b px-3.5 h-11 shrink-0 flex items-center">
				<SectionTitle>Effects</SectionTitle>
			</div>
			{effects.length === 0 ? (
				<EmptyView />
			) : (
				<ul className="flex flex-col">
					{effects.map((effect, index) => {
						const resolvedDragIndex = dragIndex ?? -1;
						const isDragging = dragIndex === index;
						const isDropTarget =
							dropIndex === index && dragIndex !== null && dragIndex !== index;
						const showTopDropIndicator =
							isDropTarget && index < resolvedDragIndex;
						const showBottomDropIndicator =
							isDropTarget && index > resolvedDragIndex;

						return (
							<li
								key={effect.id}
								draggable
								onDragStart={() => handleDragStart({ index })}
								onDragOver={(event) => handleDragOver({ event, index })}
								onDrop={() => handleDrop({ toIndex: index })}
								onDragEnd={handleDragEnd}
								className={cn(
									"group list-none",
									isDragging && "opacity-40",
									showTopDropIndicator && "border-t-2 border-primary",
									showBottomDropIndicator && "border-b-2 border-primary",
								)}
							>
								<EffectSection
									effect={effect}
									renderParams={getRenderParams({ effectId: effect.id })}
									previewParam={buildPreviewParam(effect.id)}
									onCommit={commit}
									panelControls={buildPanelControls(effect.id)}
									keyframeContext={keyframeContext}
									onToggle={() =>
										editor.timeline.toggleClipEffect({
											trackId,
											elementId: element.id,
											effectId: effect.id,
										})
									}
									onRemove={() =>
										editor.timeline.removeClipEffect({
											trackId,
											elementId: element.id,
											effectId: effect.id,
										})
									}
								/>
							</li>
						);
					})}
				</ul>
			)}
			<AdjustPresetBar element={element} trackId={trackId} />
		</div>
	);
}

function EmptyView() {
	const setActiveTab = useAssetsPanelStore((s) => s.setActiveTab);

	return (
		<div className="flex flex-col h-full items-center justify-center gap-4 text-center">
			<HugeiconsIcon
				icon={MagicWand05Icon}
				className="size-10 text-muted-foreground"
				strokeWidth={1}
			/>
			<div className="flex flex-col gap-2">
				<h3 className="font-medium text-foreground">No effects</h3>
				<p className="text-muted-foreground text-sm text-balance max-w-44">
					Add effects to this layer from the Assets panel.
				</p>
			</div>
			<Button
				variant="default"
				size="sm"
				onClick={() => setActiveTab("effects")}
			>
				Open effects
			</Button>
		</div>
	);
}

function EffectSection({
	effect,
	renderParams,
	previewParam,
	onCommit,
	onToggle,
	onRemove,
	keyframeContext,
	panelControls,
}: {
	effect: Effect;
	renderParams: ParamValues;
	previewParam: (key: string) => (value: number | string | boolean) => void;
	onCommit: () => void;
	panelControls?: Pick<ColorToolPanelProps, "setParams" | "previewEnabled" | "discardPreview">;
	onToggle?: () => void;
	onRemove?: () => void;
	keyframeContext?: ClipEffectKeyframeContext;
}) {
	const definition = effectsRegistry.get(effect.type);
	const keyframeEntries = keyframeContext
		? buildEffectParamEntries({
				element: keyframeContext.element,
				effect,
				localTime: keyframeContext.localTime,
			})
		: [];

	const renderParamField = (param: ParamDefinition) =>
		keyframeContext && param.keyframable !== false ? (
			<ClipEffectParamField
				effect={effect}
				param={param}
				baseValue={renderParams[param.key] ?? param.default}
				context={keyframeContext}
			/>
		) : (
			<PropertyParamField
				param={param}
				value={renderParams[param.key] ?? param.default}
				onPreview={previewParam(param.key)}
				onCommit={onCommit}
			/>
		);

	return (
		<Section
			sectionKey={onToggle ? `clip-effect:${effect.id}` : undefined}
			showTopBorder={false}
		>
			<SectionHeader
				className={cn(onToggle && "cursor-move")}
				trailing={
					onToggle && (
						<div className="flex items-center gap-1">
							{keyframeContext && keyframeEntries.length > 0 && (
								<KeyframeNavigator
									element={keyframeContext.element}
									trackId={keyframeContext.trackId}
									entries={keyframeEntries}
									localTime={keyframeContext.localTime}
									isPlayheadWithinElementRange={
										keyframeContext.isPlayheadWithinElementRange
									}
									label={definition.name}
								/>
							)}
							<Button
								variant={effect.enabled ? "secondary" : "ghost"}
								size="icon"
								aria-label={`Toggle ${definition.name}`}
								onClick={onToggle}
							>
								<HugeiconsIcon
									icon={effect.enabled ? ViewIcon : ViewOffSlashIcon}
								/>
							</Button>
							<Button
								variant="ghost"
								size="icon"
								aria-label={`Remove ${definition.name}`}
								onClick={onRemove}
							>
								<HugeiconsIcon icon={Delete02Icon} />
							</Button>
						</div>
					)
				}
			>
				<SectionTitle
					className={cn(onToggle && !effect.enabled && "text-muted-foreground")}
				>
					{definition.name}
				</SectionTitle>
			</SectionHeader>
			<SectionContent
				className={cn("p-0", onToggle && !effect.enabled && "opacity-50")}
			>
				{definition.panel && panelControls ? (
					<ColorToolPanel
						panel={definition.panel}
						effect={effect}
						params={Object.fromEntries(
							definition.params.map((param) => [
								param.key,
								renderParams[param.key] ?? param.default,
							]),
						)}
						renderField={(key) => {
							const param = definition.params.find((entry) => entry.key === key);
							return param ? renderParamField(param) : null;
						}}
						{...panelControls}
					/>
				) : (
					<SectionFields>
						{definition.params
							.filter((param) =>
								isParamVisible({ param, values: { ...effect.params, ...renderParams } }),
							)
							.map((param) => (
							<div key={param.key} className="flex flex-col gap-3.5">
								<div className="px-4">{renderParamField(param)}</div>
								<Separator />
							</div>
						))}
					</SectionFields>
				)}
			</SectionContent>
		</Section>
	);
}

/** A clip effect parameter with a keyframe toggle, like the Transform fields. */
function ClipEffectParamField({
	effect,
	param,
	baseValue,
	context,
}: {
	effect: Effect;
	param: ParamDefinition;
	baseValue: number | string | boolean;
	context: ClipEffectKeyframeContext;
}) {
	const { element, trackId, localTime, isPlayheadWithinElementRange } = context;
	const propertyPath = buildEffectParamPath({
		effectId: effect.id,
		paramKey: param.key,
	});
	const resolvedValue = resolveAnimationPathValueAtTime({
		animations: element.animations,
		propertyPath,
		localTime,
		fallbackValue: baseValue,
	});
	const animatedParam = useKeyframedParamProperty({
		param,
		trackId,
		elementId: element.id,
		animations: element.animations,
		propertyPath,
		localTime,
		isPlayheadWithinElementRange,
		resolvedValue,
		buildBaseUpdates: ({ value }) => ({
			effects: (element.effects ?? []).map((existing) =>
				existing.id !== effect.id
					? existing
					: { ...existing, params: { ...existing.params, [param.key]: value } },
			),
		}),
	});

	const navigation = useAdjacentKeyframes({ element, paths: [propertyPath] });

	return (
		<PropertyParamField
			param={param}
			value={resolvedValue}
			onPreview={animatedParam.onPreview}
			onCommit={animatedParam.onCommit}
			keyframe={{
				isActive: animatedParam.isKeyframedAtTime,
				isDisabled: !isPlayheadWithinElementRange,
				onToggle: animatedParam.toggleKeyframe,
				navigation,
			}}
		/>
	);
}
