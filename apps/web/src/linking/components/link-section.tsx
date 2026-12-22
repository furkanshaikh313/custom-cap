"use client";

import { Button } from "@/components/ui/button";
import {
	Section,
	SectionContent,
	SectionField,
	SectionFields,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useEditor } from "@/editor/use-editor";
import { addNullForLayers, setLayerParent } from "@/linking/commands";
import { canLink } from "@/linking/links";
import { indexElements } from "@/linking/resolve";
import type { ElementRef, VisualElement } from "@/timeline";
import { isVisualElement } from "@/timeline/element-utils";

const NONE = "none";

export function LinkSection({
	element,
	trackId,
}: {
	element: VisualElement;
	trackId: string;
}) {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const index = indexElements({ tracks });
	const parentId = element.link?.parentId ?? null;
	const candidates = [...index.values()].filter(
		(candidate) =>
			isVisualElement(candidate) &&
			(candidate.id === parentId ||
				canLink({ childId: element.id, parentId: candidate.id, index })),
	);
	const elements = [{ trackId, elementId: element.id }];

	return (
		<Section sectionKey={`${element.id}:link`}>
			<SectionHeader>
				<SectionTitle>Link</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<SectionFields>
					<SectionField label="Follow layer">
						<Select
							value={parentId ?? NONE}
							onValueChange={(value) =>
								setLayerParent({
									editor,
									elements,
									parentId: value === NONE ? null : value,
								})
							}
						>
							<SelectTrigger className="w-full" aria-label="Follow layer">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>None</SelectItem>
								{candidates.map((candidate) => (
									<SelectItem key={candidate.id} value={candidate.id}>
										{candidate.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</SectionField>
					<LinkToNullButton elements={elements} />
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

export function LinkToNullButton({
	elements,
}: {
	elements: readonly ElementRef[];
}) {
	const editor = useEditor();
	return (
		<Button
			variant="outline"
			size="sm"
			title="A null is an invisible controller. It shows here but not in the exported video."
			onClick={() => addNullForLayers({ editor, elements })}
		>
			Link to a new null
		</Button>
	);
}
