"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
	ArrowLeft01Icon,
	ArrowRight01Icon,
	KeyframeIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { findAdjacentKeyframeTime } from "@/animation/keyframe-navigation";
import {
	getElementKeyframeTimelineTimes,
	toggleKeyframeGroup,
	type ParamKeyframeEntry,
} from "@/keyframes/group";
import type { TimelineElement } from "@/timeline";
import { cn } from "@/utils/ui";
import { mediaTime, type MediaTime } from "@/wasm";

export interface KeyframeRowNavigation {
	canPrevious: boolean;
	canNext: boolean;
	onPrevious: () => void;
	onNext: () => void;
}

/** Previous/next keyframe of the given property paths relative to the playhead. */
export function useAdjacentKeyframes({
	element,
	paths,
}: {
	element: TimelineElement;
	paths: readonly string[];
}): KeyframeRowNavigation {
	const editor = useEditor();
	const playheadTime = useEditor((current) => current.playback.getCurrentTime());
	const times = getElementKeyframeTimelineTimes({ element, paths });
	const previous = findAdjacentKeyframeTime({
		times,
		current: playheadTime,
		direction: "previous",
		tolerance: 1,
	});
	const next = findAdjacentKeyframeTime({
		times,
		current: playheadTime,
		direction: "next",
		tolerance: 1,
	});
	const seek = (time: number | null) => {
		if (time !== null) editor.playback.seek({ time: mediaTime({ ticks: time }) });
	};
	return {
		canPrevious: previous !== null,
		canNext: next !== null,
		onPrevious: () => seek(previous),
		onNext: () => seek(next),
	};
}

/**
 * ◀ ◆ ▶ control for a group of properties: jump to the previous/next
 * keyframe, or key all of them at the playhead (or remove the keyframes
 * there) in one click.
 */
export function KeyframeNavigator({
	element,
	trackId,
	entries,
	localTime,
	isPlayheadWithinElementRange,
	label,
	className,
}: {
	element: TimelineElement;
	trackId: string;
	entries: ParamKeyframeEntry[];
	localTime: MediaTime;
	isPlayheadWithinElementRange: boolean;
	label: string;
	className?: string;
}) {
	const editor = useEditor();
	const playheadTime = useEditor((current) => current.playback.getCurrentTime());
	if (entries.length === 0) return null;

	const paths = entries.map((entry) => entry.propertyPath);
	const times = getElementKeyframeTimelineTimes({ element, paths });
	const previous = findAdjacentKeyframeTime({
		times,
		current: playheadTime,
		direction: "previous",
		tolerance: 1,
	});
	const next = findAdjacentKeyframeTime({
		times,
		current: playheadTime,
		direction: "next",
		tolerance: 1,
	});
	const keyedCount = entries.filter((entry) => entry.keyframeIdAtTime).length;
	const isKeyed = keyedCount > 0;
	const isFullyKeyed = keyedCount === entries.length;

	const seek = (time: number | null) => {
		if (time !== null) editor.playback.seek({ time: mediaTime({ ticks: time }) });
	};

	return (
		<div
			className={cn("flex items-center gap-0.5", className)}
			data-keyframe-navigator={label}
		>
			<Button
				variant="text"
				size="icon"
				title={`Previous ${label} keyframe`}
				disabled={previous === null}
				onClick={() => seek(previous)}
				data-keyframe-nav="previous"
				className="size-6 [&>svg]:size-3.5"
			>
				<HugeiconsIcon icon={ArrowLeft01Icon} />
			</Button>
			<Button
				variant="text"
				size="icon"
				aria-pressed={isKeyed}
				title={
					isFullyKeyed
						? `Remove ${label} keyframes at playhead`
						: `Add keyframes for all ${label} properties`
				}
				disabled={!isPlayheadWithinElementRange}
				onClick={() =>
					toggleKeyframeGroup({
						editor,
						trackId,
						elementId: element.id,
						entries,
						localTime,
					})
				}
				data-keyframe-nav="toggle"
				data-keyed={isFullyKeyed ? "all" : isKeyed ? "some" : "none"}
				className="size-6 [&>svg]:size-3.5"
			>
				<HugeiconsIcon
					icon={KeyframeIcon}
					className={cn(
						isFullyKeyed && "text-primary fill-primary",
						isKeyed && !isFullyKeyed && "text-primary",
					)}
				/>
			</Button>
			<Button
				variant="text"
				size="icon"
				title={`Next ${label} keyframe`}
				disabled={next === null}
				onClick={() => seek(next)}
				data-keyframe-nav="next"
				className="size-6 [&>svg]:size-3.5"
			>
				<HugeiconsIcon icon={ArrowRight01Icon} />
			</Button>
		</div>
	);
}
