import type { EditorCore } from "@/core";
import {
	buildPasteClipboardCommand,
	copyClipboardEntry,
	type ClipboardEntry,
	type CopyContext,
	type PasteContext,
} from "@/clipboard";
import {
	applyLayerStyle,
	readLayerStyle,
	type LayerStyle,
} from "@/clipboard/style";
import {
	buildDefaultGraphicInstance,
	CAMERA_GRAPHIC_ID,
	NULL_GRAPHIC_ID,
} from "@/graphics";
import type { TimelineElement, VisualElement } from "@/timeline";
import { isVisualElement } from "@/timeline/element-utils";
import type { MediaTime } from "@/wasm";

type StylableElement = Exclude<VisualElement, { type: "effect" }>;

/** Layers that are drawn. Nulls and cameras have nothing to style. */
function isStylable(element: TimelineElement): element is StylableElement {
	return (
		isVisualElement(element) &&
		!(
			element.type === "graphic" &&
			(element.definitionId === NULL_GRAPHIC_ID ||
				element.definitionId === CAMERA_GRAPHIC_ID)
		)
	);
}

/** Null for elements without a look of their own. */
export function getLayerStyle(element: TimelineElement): LayerStyle | null {
	if (!isStylable(element)) return null;
	return readLayerStyle(
		element.type === "graphic"
			? {
					...element,
					// Shapes saved by older versions don't have every setting.
					params: {
						...buildDefaultGraphicInstance({
							definitionId: element.definitionId,
						}).params,
						...element.params,
					},
				}
			: element,
	);
}

/** The changes that give an element a copied look, or null if it can't have one. */
export function buildLayerStylePatch({
	element,
	style,
}: {
	element: TimelineElement;
	style: LayerStyle;
}): Partial<TimelineElement> | null {
	return isStylable(element) ? applyLayerStyle({ layer: element, style }) : null;
}

export class ClipboardManager {
	private entry: ClipboardEntry | null = null;
	/** Kept apart from `entry`, so copying a style keeps the copied layers. */
	private style: LayerStyle | null = null;
	private listeners = new Set<() => void>();

	constructor(private editor: EditorCore) {}

	getEntry(): ClipboardEntry | null {
		return this.entry;
	}

	hasEntry(): boolean {
		return this.entry !== null;
	}

	copy(): boolean {
		const entry = copyClipboardEntry({
			context: this.getCopyContext(),
		});
		if (!entry) {
			return false;
		}

		this.entry = entry;
		this.notify();
		return true;
	}

	paste({ time }: { time?: MediaTime } = {}): boolean {
		if (!this.entry) {
			return false;
		}

		const command = buildPasteClipboardCommand({
			entry: this.entry,
			context: this.getPasteContext({ time }),
		});
		if (!command) {
			return false;
		}

		this.editor.command.execute({ command });
		return true;
	}

	hasStyle(): boolean {
		return this.style !== null;
	}

	copyStyle(): boolean {
		const [first] = this.getStylableSelection();
		if (!first) return false;
		this.style = getLayerStyle(first.element);
		this.notify();
		return true;
	}

	/** Gives every selected layer the copied look, as one undo step. */
	pasteStyle(): boolean {
		const { style } = this;
		const targets = this.getStylableSelection();
		if (!style || targets.length === 0) return false;
		this.editor.timeline.updateElements({
			updates: targets.map(({ trackId, element }) => ({
				trackId,
				elementId: element.id,
				patch: applyLayerStyle({ layer: element, style }),
			})),
		});
		return true;
	}

	private getStylableSelection() {
		return this.editor.selection
			.getSelectedElements()
			.flatMap(({ trackId, elementId }) => {
				const element = this.editor.timeline
					.getTrackById({ trackId })
					?.elements.find(({ id }) => id === elementId);
				return element && isStylable(element) ? [{ trackId, element }] : [];
			});
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private getCopyContext(): CopyContext {
		return {
			editor: this.editor,
			selectedElements: this.editor.selection.getSelectedElements(),
			selectedKeyframes: this.editor.selection.getSelectedKeyframes(),
		};
	}

	private getPasteContext({ time }: { time?: MediaTime }): PasteContext {
		return {
			editor: this.editor,
			selectedElements: this.editor.selection.getSelectedElements(),
			selectedKeyframes: this.editor.selection.getSelectedKeyframes(),
			time: time ?? this.editor.playback.getCurrentTime(),
		};
	}

	private notify(): void {
		this.listeners.forEach((listener) => {
			listener();
		});
	}
}
