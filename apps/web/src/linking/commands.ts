import {
	BatchCommand,
	InsertElementCommand,
	UpdateElementsCommand,
} from "@/commands";
import { Command, type CommandResult } from "@/commands/base-command";
import { EditorCore } from "@/core";
import { NULL_GRAPHIC_ID } from "@/graphics";
import type { ElementRef, TimelineElement } from "@/timeline/types";
import { buildGraphicElement, isVisualElement } from "@/timeline/element-utils";
import { maxMediaTime, subMediaTime, type MediaTime } from "@/wasm";
import { attach, canLink, detach, followsAny } from "./links";
import {
	hasTransformKeyframes,
	indexElements,
	linkChangeToPatch,
	ownTransformAt,
	parentWorldAt,
	worldTransformAt,
} from "./resolve";

/** Makes layers follow `parentId`, or nothing. They stay where they are at the playhead. */
export class SetLayerParentCommand extends Command {
	private applied: UpdateElementsCommand | null = null;
	private readonly elements: readonly ElementRef[];
	private readonly parentId: string | null;

	constructor({
		elements,
		parentId,
	}: {
		elements: readonly ElementRef[];
		parentId: string | null;
	}) {
		super();
		this.elements = elements;
		this.parentId = parentId;
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		const index = indexElements({
			tracks: editor.scenes.getActiveScene().tracks,
		});
		const time = editor.playback.getCurrentTime();
		const parent = this.parentId ? index.get(this.parentId) : undefined;

		const updates = this.elements.flatMap(({ trackId, elementId }) => {
			const element = index.get(elementId);
			if (!element || !isVisualElement(element)) return [];
			const current = {
				element,
				ownTransform: ownTransformAt({ element, time }),
				parentWorld: parentWorldAt({ element, time, index }),
				hasTransformKeyframes: hasTransformKeyframes({ element }),
			};
			if (!this.parentId) {
				return [
					{
						trackId,
						elementId,
						patch: linkChangeToPatch({ element, change: detach(current) }),
					},
				];
			}
			if (
				!parent ||
				!canLink({ childId: elementId, parentId: parent.id, index })
			) {
				return [];
			}
			const change = attach({
				...current,
				parentId: parent.id,
				newParentWorld: worldTransformAt({ element: parent, time, index }),
			});
			return [
				{ trackId, elementId, patch: linkChangeToPatch({ element, change }) },
			];
		});

		this.applied = new UpdateElementsCommand({ updates });
		return this.applied.execute();
	}

	undo(): void {
		this.applied?.undo();
	}
}

export function setLayerParent({
	editor,
	elements,
	parentId,
}: {
	editor: EditorCore;
	elements: readonly ElementRef[];
	parentId: string | null;
}): void {
	editor.command.execute({
		command: new SetLayerParentCommand({ elements, parentId }),
	});
}

/** Adds a null in the middle of the given layers, covering their time, and links them to it. */
export function addNullForLayers({
	editor,
	elements,
}: {
	editor: EditorCore;
	elements: readonly ElementRef[];
}): void {
	const index = indexElements({ tracks: editor.scenes.getActiveScene().tracks });
	const time = editor.playback.getCurrentTime();
	const ids = new Set(elements.map(({ elementId }) => elementId));
	const layers = elements.flatMap((ref) => {
		const element = index.get(ref.elementId);
		// Layers following another selected layer already come along with it.
		return element &&
			isVisualElement(element) &&
			!followsAny({ elementId: element.id, ids, index })
			? [{ ref, element }]
			: [];
	});
	const [first] = layers;
	if (!first) return;

	const positions = layers.map(
		({ element }) => worldTransformAt({ element, time, index }).position,
	);
	const average = (axis: "x" | "y") =>
		positions.reduce((total, position) => total + position[axis], 0) /
		positions.length;
	const startTime = layers.reduce<MediaTime>(
		(earliest, { element }) =>
			element.startTime < earliest ? element.startTime : earliest,
		first.element.startTime,
	);
	const duration = layers.reduce<MediaTime>(
		(longest, { element }) =>
			maxMediaTime({ a: longest, b: spanFrom({ element, startTime }) }),
		first.element.duration,
	);

	const insert = new InsertElementCommand({
		element: {
			...buildGraphicElement({
				definitionId: NULL_GRAPHIC_ID,
				startTime,
				params: {
					"transform.positionX": average("x"),
					"transform.positionY": average("y"),
				},
			}),
			duration,
		},
		placement: { mode: "auto" },
	});
	editor.command.execute({
		command: new BatchCommand([
			insert,
			new SetLayerParentCommand({
				elements: layers.map(({ ref }) => ref),
				parentId: insert.getElementId(),
			}),
		]),
	});
}

function spanFrom({
	element,
	startTime,
}: {
	element: TimelineElement;
	startTime: MediaTime;
}): MediaTime {
	return (subMediaTime({ a: element.startTime, b: startTime }) +
		element.duration) as MediaTime;
}
