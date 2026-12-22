"use client";

import { Button } from "@/components/ui/button";
import { SectionField } from "@/components/section";
import { ElementParamsTab } from "@/components/editor/panels/properties/components/element-params-tab";
import { useEditor } from "@/editor/use-editor";
import type { VisualElement } from "@/timeline";
import { addCamera } from "../add-camera";
import { DEPTH_PARAM_KEYS, FIXED_TO_SCREEN_KEY } from "../camera";

const PARAM_KEYS = [...DEPTH_PARAM_KEYS, FIXED_TO_SCREEN_KEY];

export function DepthSection({
	element,
	trackId,
}: {
	element: VisualElement;
	trackId: string;
}) {
	const editor = useEditor();
	return (
		<ElementParamsTab
			element={element}
			trackId={trackId}
			paramKeys={PARAM_KEYS}
			sectionKey="3D"
			sectionTitle="3D"
		>
			<SectionField label="Camera">
				<Button
					variant="outline"
					size="sm"
					className="w-full"
					onClick={() => addCamera({ editor })}
				>
					Add or select camera
				</Button>
			</SectionField>
		</ElementParamsTab>
	);
}
