import { toast } from "sonner";
import {
	Command,
	createElementSelectionResult,
	type CommandResult,
} from "@/commands/base-command";
import { EditorCore } from "@/core";
import { GROUP_GRAPHIC_ID } from "@/graphics";
import { DEPTH_PARAM_KEYS } from "@/scene3d/camera";
import { applyLink, renameLinkIds } from "@/linking/links";
import {
	hasTransformKeyframes,
	mapSceneElements,
	releaseOrphanedLinks,
	transformToParams,
	worldTransformAt,
	indexElements,
	ownTransformAt,
} from "@/linking/resolve";
import { areTransformsClose, IDENTITY_TRANSFORM } from "@/linking/transform";
import type {
	ElementRef,
	GraphicElement,
	SceneTracks,
	TimelineElement,
} from "@/timeline";
import { buildGraphicElement, isVisualElement } from "@/timeline/element-utils";
import { generateUUID } from "@/utils/id";
import { measureLayers } from "./box";
import { spreadTracks, takeLayers } from "./build";
import { placeOnOuterTimeline } from "./crop";
import {
	collectElementsDeep,
	findGroup,
	isGroup,
	mapElements,
	type GroupElement,
} from "./tree";

class GroupLayersCommand extends Command {
	private before: SceneTracks | null = null;
	private readonly groupId = generateUUID();
	private readonly trackId = generateUUID();

	constructor(private readonly elements: readonly ElementRef[]) {
		super();
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		const before = editor.scenes.getActiveScene().tracks;
		const taken = takeLayers({
			tracks: before,
			elements: this.elements,
			createId: generateUUID,
		});
		if (!taken) return;
		this.before = before;

		const ids = new Set(this.elements.map(({ elementId }) => elementId));
		// Layers that followed something outside the group stay where they are.
		const released = indexElements({
			tracks: releaseOrphanedLinks({
				before,
				after: mapElements({
					tracks: before,
					update: (element) => (ids.has(element.id) ? element : null),
				}),
				time: editor.playback.getCurrentTime(),
			}),
		});
		const inside = mapSceneElements({
			tracks: taken.inside,
			update: (element) => {
				const free = released.get(element.id);
				return free
					? ({ ...free, startTime: element.startTime } as TimelineElement)
					: element;
			},
		});
		const box = measureLayers({
			tracks: inside,
			mediaAssets: editor.media.getAssets(),
			canvas: editor.project.getActive().settings.canvasSize,
		});
		const group: GraphicElement = {
			...buildGraphicElement({
				definitionId: GROUP_GRAPHIC_ID,
				startTime: taken.startTime,
				params: {
					"transform.positionX": box.x,
					"transform.positionY": box.y,
				},
			}),
			id: this.groupId,
			duration: taken.duration,
			sourceDuration: taken.duration,
			group: { tracks: inside, box, pivot: { x: box.x, y: box.y } },
		};
		const { overlay } = taken.remaining;
		editor.timeline.updateTracks({
			...taken.remaining,
			overlay: [
				...overlay.slice(0, taken.insertIndex),
				{
					id: this.trackId,
					name: "Group",
					type: "graphic",
					hidden: false,
					elements: [group],
				},
				...overlay.slice(taken.insertIndex),
			],
		});
		return createElementSelectionResult([
			{ trackId: this.trackId, elementId: this.groupId },
		]);
	}

	undo(): void {
		if (this.before) {
			EditorCore.getInstance().timeline.updateTracks(this.before);
		}
	}
}

/** Keeps the layers of a group where they appear, without the group around them. */
function releaseLayer({
	element,
	group,
	world,
}: {
	element: TimelineElement;
	group: GroupElement;
	/** Where the group is on the canvas. */
	world: ReturnType<typeof worldTransformAt>;
}): TimelineElement {
	// Layers that follow another one are carried along by it.
	if (!isVisualElement(element) || element.link?.parentId) return element;
	const from = { ...IDENTITY_TRANSFORM, position: group.group.pivot };
	if (areTransformsClose({ left: from, right: world })) return element;
	const link = {
		parentId: null,
		bind: IDENTITY_TRANSFORM,
		stages: [...(element.link?.stages ?? []), { from, to: world }],
	};
	if (hasTransformKeyframes({ element })) return { ...element, link };
	return {
		...element,
		link: undefined,
		params: transformToParams({
			params: element.params,
			transform: applyLink({
				element: { link },
				transform: ownTransformAt({ element, time: element.startTime }),
				parentWorld: null,
			}),
		}),
	};
}

class UngroupCommand extends Command {
	private before: SceneTracks | null = null;

	constructor(private readonly elements: readonly ElementRef[]) {
		super();
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		const before = editor.scenes.getActiveScene().tracks;
		const time = editor.playback.getCurrentTime();
		this.before = before;
		let tracks = before;
		const placed: ElementRef[] = [];

		for (const { trackId, elementId } of this.elements) {
			const group = findGroup({ tracks, elementId });
			if (!group) continue;
			const during = Math.max(
				group.startTime,
				Math.min(group.startTime + group.duration - 1, time),
			);
			const world = worldTransformAt({
				element: group,
				time: during,
				index: indexElements({ tracks }),
			});
			// Copies of a group hold elements with the same ids.
			const used = new Set(
				collectElementsDeep(
					mapElements({
						tracks,
						update: (element) => (element.id === elementId ? null : element),
					}),
				).map(({ id }) => id),
			);
			const renamed = new Map<string, string>();
			for (const { id } of collectElementsDeep(group.group.tracks)) {
				if (used.has(id)) renamed.set(id, generateUUID());
			}
			const inside = mapElements({
				tracks: group.group.tracks,
				update: (element) => {
					const moved = placeOnOuterTimeline({
						element: releaseLayer({ element, group, world }),
						group,
					});
					if (!moved) return null;
					const id = renamed.get(moved.id) ?? moved.id;
					return renameLinkIds({ element: { ...moved, id }, renamed });
				},
			});
			const result = spreadTracks({
				tracks,
				groupTrackId: trackId,
				groupId: elementId,
				inside,
				createId: generateUUID,
			});
			tracks = result.tracks;
			placed.push(...result.placed);
		}
		editor.timeline.updateTracks(tracks);
		return createElementSelectionResult(placed);
	}

	undo(): void {
		if (this.before) {
			EditorCore.getInstance().timeline.updateTracks(this.before);
		}
	}
}

function selectedElements(editor: EditorCore) {
	return editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.map(({ track, element }) => ({
			ref: { trackId: track.id, elementId: element.id },
			element,
		}));
}

export function groupSelection({ editor }: { editor: EditorCore }): void {
	const selected = selectedElements(editor);
	if (!selected.some(({ element }) => element.type !== "audio")) return;
	editor.command.execute({
		command: new GroupLayersCommand(selected.map(({ ref }) => ref)),
	});
}

export function ungroupSelection({ editor }: { editor: EditorCore }): void {
	const groups = selectedElements(editor).flatMap(({ ref, element }) =>
		isGroup(element) ? [{ ref, element }] : [],
	);
	if (groups.length === 0) return;
	const losesLook = groups.some(
		({ element }) =>
			(element.effects?.length ?? 0) > 0 ||
			(element.masks?.length ?? 0) > 0 ||
			Object.keys(element.animations ?? {}).length > 0 ||
			(element.params.opacity ?? 1) !== 1 ||
			(element.params.blendMode ?? "normal") !== "normal" ||
			(element.params.matte ?? "none") !== "none" ||
			DEPTH_PARAM_KEYS.some((key) => (element.params[key] ?? 0) !== 0),
	);
	editor.command.execute({
		command: new UngroupCommand(groups.map(({ ref }) => ref)),
	});
	if (losesLook) {
		toast.info("The group's own effects, masks, opacity, 3D and keyframes were removed");
	}
}
