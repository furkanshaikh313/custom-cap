"use client";

import { useEditor } from "@/editor/use-editor";
import { Section, SectionContent, SectionField, SectionFields, SectionHeader, SectionTitle } from "@/components/section";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { TRANSITION_DEFINITIONS } from "@/transitions/definitions";
import { findCutsOnTrack } from "@/transitions/cuts";
import { DEFAULT_TRANSITION_DURATION_TICKS } from "@/transitions/resolve";
import type { ImageElement, VideoElement, VideoTrack } from "@/timeline";

const TICKS_PER_SECOND = 120_000;
const MIN_DURATION_TICKS = 12_000; // 0.1 s
const NONE = "none";

export function TransitionTab({
	element,
	trackId,
}: {
	element: VideoElement | ImageElement;
	trackId: string;
}) {
	const editor = useEditor();
	const track = editor.timeline.getTrackById({ trackId }) as VideoTrack | null;
	const cut = track
		? findCutsOnTrack(track).find((candidate) => candidate.incomingElementId === element.id)
		: undefined;
	const transition = element.transitionIn;

	const commit = (next: VideoElement["transitionIn"]) => {
		editor.timeline.updateElements({
			updates: [{ trackId, elementId: element.id, patch: { transitionIn: next } }],
		});
	};

	if (!cut) {
		return (
			<Section sectionKey={`${element.id}:transition`}>
				<SectionHeader>
					<SectionTitle>Transition</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<p className="text-muted-foreground text-sm">
						Transitions play at the cut between this clip and the clip that ends where it starts.
						Move a clip right up against this one to add one.
					</p>
				</SectionContent>
			</Section>
		);
	}

	const maxTicks = Math.max(MIN_DURATION_TICKS, cut.maxDuration);
	const durationTicks = Math.min(transition?.duration ?? DEFAULT_TRANSITION_DURATION_TICKS, maxTicks);

	return (
		<Section collapsible sectionKey={`${element.id}:transition`}>
			<SectionHeader>
				<SectionTitle>Transition in</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<SectionFields>
					<SectionField label="Type">
						<Select
							value={transition?.type ?? NONE}
							onValueChange={(type) =>
								commit(type === NONE ? undefined : { type, duration: durationTicks })
							}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>None</SelectItem>
								{TRANSITION_DEFINITIONS.map((definition) => (
									<SelectItem key={definition.type} value={definition.type}>
										{definition.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</SectionField>
					{transition && (
						<SectionField label={`Duration  ${(durationTicks / TICKS_PER_SECOND).toFixed(1)}s`}>
							<Slider
								min={MIN_DURATION_TICKS}
								max={maxTicks}
								step={TICKS_PER_SECOND / 10}
								value={[durationTicks]}
								onValueChange={([value]) =>
									editor.timeline.previewElements({
										updates: [
											{ trackId, elementId: element.id, updates: { transitionIn: { ...transition, duration: value } } },
										],
									})
								}
								onValueCommit={([value]) => commit({ ...transition, duration: value })}
							/>
						</SectionField>
					)}
				</SectionFields>
			</SectionContent>
		</Section>
	);
}
