import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { useEditor } from "@/editor/use-editor";
import { loadFonts } from "@/fonts/google-fonts";
import { DEFAULTS } from "@/timeline/defaults";
import { buildTextElement } from "@/timeline/element-utils";
import { TEXT_STYLE_PRESETS, type TextStylePreset } from "@/text/presets";
import type { MediaTime } from "@/wasm";
import { useEffect } from "react";

function presetCss(preset: TextStylePreset): React.CSSProperties {
	const p = preset.params;
	const shadow =
		p["shadow.enabled"] === true
			? `${(p["shadow.offsetX"] as number) / 4}px ${(p["shadow.offsetY"] as number) / 4}px ${(p["shadow.blur"] as number) / 4}px ${p["shadow.color"]}`
			: undefined;
	const background = p["background.enabled"] === true;
	return {
		fontFamily: `"${p.fontFamily as string}", sans-serif`,
		fontWeight: (p.fontWeight as string) ?? "normal",
		fontStyle: (p.fontStyle as string) ?? "normal",
		color: p.color as string,
		letterSpacing: typeof p.letterSpacing === "number" ? `${(p.letterSpacing as number) / 4}px` : undefined,
		textShadow: shadow,
		WebkitTextStroke:
			p["stroke.enabled"] === true ? `${Math.max(1, (p["stroke.width"] as number) / 8)}px ${p["stroke.color"]}` : undefined,
		paintOrder: "stroke fill",
		background: background ? (p["background.color"] as string) : undefined,
		borderRadius: background ? `${Math.min(999, (p["background.cornerRadius"] as number) / 4)}px` : undefined,
		padding: background ? "1px 6px" : undefined,
	};
}

export function TextView() {
	const editor = useEditor();

	useEffect(() => {
		// Load the preset fonts so the style tiles render in their real typefaces.
		void loadFonts({
			families: [...new Set(TEXT_STYLE_PRESETS.map((preset) => preset.params.fontFamily as string))],
		});
	}, []);

	const handleAddToTimeline = ({ currentTime }: { currentTime: MediaTime }) => {
		const activeScene = editor.scenes.getActiveScene();
		if (!activeScene) return;

		const element = buildTextElement({
			raw: DEFAULTS.text.element,
			startTime: currentTime,
		});

		editor.timeline.insertElement({
			element,
			placement: { mode: "auto" },
		});
	};

	const addPreset = async ({
		preset,
		currentTime,
	}: {
		preset: TextStylePreset;
		currentTime: MediaTime;
	}) => {
		await loadFonts({ families: [preset.params.fontFamily as string] });
		const element = buildTextElement({
			raw: {
				name: preset.sample,
				params: { ...DEFAULTS.text.element.params, ...preset.params, content: preset.sample },
			},
			startTime: currentTime,
		});
		editor.timeline.insertElement({ element, placement: { mode: "auto" } });
	};

	return (
		<PanelView title="Text">
			<DraggableItem
				name="Default text"
				preview={
					<div className="bg-accent flex size-full items-center justify-center rounded">
						<span className="text-xs select-none">Default text</span>
					</div>
				}
				dragData={{
					id: "temp-text-id",
					type: DEFAULTS.text.element.type,
					name: DEFAULTS.text.element.name,
					content: "Default text",
				}}
				aspectRatio={1}
				onAddToTimeline={handleAddToTimeline}
				shouldShowLabel={false}
			/>
			<p className="text-muted-foreground mt-3 mb-1 text-xs">Text styles</p>
			<div className="grid grid-cols-2 gap-2" data-text-styles>
				{TEXT_STYLE_PRESETS.map((preset) => (
					<DraggableItem
						key={preset.id}
						name={preset.name}
						preview={
							<div
								className="flex size-full items-center justify-center overflow-hidden rounded bg-neutral-600"
								data-text-style={preset.id}
								title={preset.name}
							>
								<span className="truncate px-1 text-[15px] select-none" style={presetCss(preset)}>
									{preset.sample}
								</span>
							</div>
						}
						dragData={{
							id: `text-style-${preset.id}`,
							type: "text",
							name: preset.sample,
							content: preset.sample,
						}}
						aspectRatio={16 / 9}
						// Timeline drops build plain text, so styles are added with the + button only.
						isDraggable={false}
						onAddToTimeline={({ currentTime }) => void addPreset({ preset, currentTime })}
						shouldShowLabel={false}
					/>
				))}
			</div>
		</PanelView>
	);
}
