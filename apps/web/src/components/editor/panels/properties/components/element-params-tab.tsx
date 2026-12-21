"use client";

import { resolveAnimationPathValueAtTime } from "@/animation";
import { Section, SectionContent, SectionFields } from "@/components/section";
import { useElementPlayhead } from "@/components/editor/panels/properties/hooks/use-element-playhead";
import { useKeyframedParamProperty } from "@/components/editor/panels/properties/hooks/use-keyframed-param-property";
import { PropertyParamField } from "@/components/editor/panels/properties/components/property-param-field";
import type { ParamValue, ParamValues } from "@/params";
import {
	getElementParams,
	readElementParamValue,
	writeElementParamValue,
	type ElementParamDefinition,
} from "@/params/registry";
import type { TimelineElement } from "@/timeline";
import type { MediaTime } from "@/wasm";
import {
	KeyframeNavigator,
	useAdjacentKeyframes,
} from "@/keyframes/components/keyframe-navigator";
import { buildElementParamEntries } from "@/keyframes/group";

export function ElementParamsTab({
	element,
	trackId,
	paramKeys,
	sectionKey,
}: {
	element: TimelineElement;
	trackId: string;
	paramKeys?: readonly string[];
	sectionKey: string;
}) {
	const { localTime, isPlayheadWithinElementRange } = useElementPlayhead({
		startTime: element.startTime,
		duration: element.duration,
	});
	const params = getElementParams({ element }).filter(
		(param) => !paramKeys || paramKeys.includes(param.key),
	);
	const baseValues = buildValues({ element, params });
	const visibleParams = params.filter((param) =>
		isVisible({ param, values: baseValues }),
	);
	const groups = groupParamsBySection({ params: visibleParams, sectionKey });

	return (
		<Section sectionKey={`${element.id}:${sectionKey}`}>
			<SectionContent className="pt-4">
				<SectionFields>
					{groups.map((group) => (
						<ParamGroup
							key={group.key}
							group={group}
							element={element}
							trackId={trackId}
							baseValues={baseValues}
							localTime={localTime}
							isPlayheadWithinElementRange={isPlayheadWithinElementRange}
							showHeader={groups.length > 1}
						/>
					))}
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

interface ParamSectionGroup {
	key: string;
	params: ElementParamDefinition[];
}

/**
 * Splits a tab's params into CapCut-style sections: params sharing a dotted
 * prefix other than the tab's own (e.g. `background.*` in the Text tab)
 * form their own section with its own keyframe button.
 */
export function groupParamsBySection({
	params,
	sectionKey,
}: {
	params: readonly ElementParamDefinition[];
	sectionKey: string;
}): ParamSectionGroup[] {
	const groups: ParamSectionGroup[] = [];
	for (const param of params) {
		const dot = param.key.indexOf(".");
		const prefix = dot > 0 ? param.key.slice(0, dot) : sectionKey;
		const key = prefix === sectionKey ? sectionKey : prefix;
		let group = groups.find((existing) => existing.key === key);
		if (!group) {
			group = { key, params: [] };
			groups.push(group);
		}
		group.params.push(param);
	}
	return groups.sort((left, right) =>
		left.key === sectionKey ? -1 : right.key === sectionKey ? 1 : 0,
	);
}

function ParamGroup({
	group,
	element,
	trackId,
	baseValues,
	localTime,
	isPlayheadWithinElementRange,
	showHeader,
}: {
	group: ParamSectionGroup;
	element: TimelineElement;
	trackId: string;
	baseValues: ParamValues;
	localTime: MediaTime;
	isPlayheadWithinElementRange: boolean;
	showHeader: boolean;
}) {
	const keyframeEntries = buildElementParamEntries({
		element,
		localTime,
		paramKeys: group.params.map((param) => param.key),
	});
	const title = group.key.charAt(0).toUpperCase() + group.key.slice(1);
	return (
		<>
			{(keyframeEntries.length > 0 || showHeader) && (
				<div
					className="-mt-1 flex items-center justify-between"
					data-keyframe-section={group.key}
				>
					<span className="text-muted-foreground text-xs">
						{showHeader ? title : "Keyframes"}
					</span>
					<KeyframeNavigator
						element={element}
						trackId={trackId}
						entries={keyframeEntries}
						localTime={localTime}
						isPlayheadWithinElementRange={isPlayheadWithinElementRange}
						label={group.key}
					/>
				</div>
			)}
			{group.params.map((param) => (
				<ElementParamField
					key={param.key}
					element={element}
					trackId={trackId}
					param={param}
					baseValue={baseValues[param.key] ?? param.default}
					localTime={localTime}
					isPlayheadWithinElementRange={isPlayheadWithinElementRange}
				/>
			))}
		</>
	);
}

function ElementParamField({
	element,
	trackId,
	param,
	baseValue,
	localTime,
	isPlayheadWithinElementRange,
}: {
	element: TimelineElement;
	trackId: string;
	param: ElementParamDefinition;
	baseValue: ParamValue;
	localTime: MediaTime;
	isPlayheadWithinElementRange: boolean;
}) {
	const resolvedValue = resolveAnimationPathValueAtTime({
		animations: element.animations,
		propertyPath: param.key,
		localTime,
		fallbackValue: baseValue,
	});
	const animatedParam = useKeyframedParamProperty({
		param,
		trackId,
		elementId: element.id,
		animations: element.animations,
		propertyPath: param.key,
		localTime,
		isPlayheadWithinElementRange,
		resolvedValue,
		buildBaseUpdates: ({ value }) =>
			writeElementParamValue({ element, param, value }),
	});
	const navigation = useAdjacentKeyframes({ element, paths: [param.key] });

	return (
		<PropertyParamField
			param={param}
			value={resolvedValue}
			onPreview={animatedParam.onPreview}
			onCommit={animatedParam.onCommit}
			keyframe={
				param.keyframable === false
					? undefined
					: {
							isActive: animatedParam.isKeyframedAtTime,
							isDisabled: !isPlayheadWithinElementRange,
							onToggle: animatedParam.toggleKeyframe,
							navigation,
						}
			}
		/>
	);
}

function buildValues({
	element,
	params,
}: {
	element: TimelineElement;
	params: readonly ElementParamDefinition[];
}): ParamValues {
	const values: ParamValues = {};
	for (const param of params) {
		const value = readElementParamValue({ element, param });
		if (value !== null) {
			values[param.key] = value;
		}
	}
	return values;
}

function isVisible({
	param,
	values,
}: {
	param: ElementParamDefinition;
	values: ParamValues;
}): boolean {
	return (param.dependencies ?? []).every((dependency) =>
		areParamValuesEqual({
			left: values[dependency.param],
			right: dependency.equals,
		}),
	);
}

function areParamValuesEqual({
	left,
	right,
}: {
	left: ParamValue | undefined;
	right: ParamValue;
}): boolean {
	return left === right;
}
