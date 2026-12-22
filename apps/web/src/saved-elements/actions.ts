import { toast } from "sonner";
import {
	Command,
	createElementSelectionResult,
	type CommandResult,
} from "@/commands/base-command";
import { BatchCommand } from "@/commands/batch-command";
import { AddMediaAssetCommand } from "@/commands/media";
import { PasteCommand } from "@/commands/timeline";
import { EditorCore } from "@/core";
import { loadFonts } from "@/fonts/google-fonts";
import { isolateLayers } from "@/groups/isolate";
import { allTracks } from "@/groups/tree";
import type { MediaAsset } from "@/media/types";
import { renderLayersThumbnail } from "@/services/renderer/layers-thumbnail";
import { CURRENT_PROJECT_VERSION } from "@/services/storage/migrations";
import type { ElementRef, SceneTracks } from "@/timeline";
import { getElementFontFamilies } from "@/timeline/element-utils";
import { generateUUID } from "@/utils/id";
import type { MediaTime } from "@/wasm";
import {
	describeLayers,
	placeLayers,
	stackLayers,
	toStorable,
	usedMediaIds,
} from "./layers";
import { savedElements } from "./library";
import type { SavedElement } from "./types";

const describeError = (error: unknown) =>
	error instanceof Error ? error.message : undefined;

/** Keeps layers, with their media, for use in any project. */
export async function saveElements({
	editor,
	elements,
}: {
	editor: EditorCore;
	elements: readonly ElementRef[];
}): Promise<void> {
	const taken = isolateLayers({
		tracks: editor.scenes.getActiveScene().tracks,
		elements,
		time: editor.playback.getCurrentTime(),
		createId: generateUUID,
		allowAudioOnly: true,
	});
	if (!taken) return;
	try {
		const tracks = toStorable(taken.inside);
		const mediaIds = usedMediaIds(tracks);
		const media = editor.media
			.getAssets()
			.filter(({ id }) => mediaIds.has(id));
		const name = describeLayers(tracks);
		const { canvasSize, fps } = editor.project.getActive().settings;
		const thumbnail = await renderLayersThumbnail({
			tracks,
			media,
			duration: taken.duration,
			canvasSize,
			fps,
		});
		editor.renderer.redrawPreview();
		await savedElements.add({
			element: {
				id: generateUUID(),
				name,
				createdAt: Date.now(),
				duration: taken.duration,
				thumbnail,
				tracks,
				version: CURRENT_PROJECT_VERSION,
			},
			media,
		});
		toast.success(`Saved "${name}"`, {
			description: "Find it under Saved, in any project.",
		});
	} catch (error) {
		console.error("Failed to save element:", error);
		toast.error("Couldn't save this", { description: describeError(error) });
	}
}

class StackLayersCommand extends Command {
	private before: SceneTracks | null = null;

	constructor(private readonly layers: SceneTracks) {
		super();
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		this.before = editor.scenes.getActiveScene().tracks;
		editor.timeline.updateTracks(
			stackLayers({ tracks: this.before, layers: this.layers }),
		);
		return createElementSelectionResult(
			allTracks(this.layers).flatMap((track) =>
				track.elements.map(({ id }) => ({ trackId: track.id, elementId: id })),
			),
		);
	}

	undo(): void {
		if (this.before) {
			EditorCore.getInstance().timeline.updateTracks(this.before);
		}
	}
}

const isSameFile = (a: MediaAsset, b: MediaAsset) =>
	a.name === b.name &&
	a.type === b.type &&
	a.file.size === b.file.size &&
	a.duration === b.duration;

/** Puts a saved element on the timeline at the playhead, as one undo step. */
export async function insertSavedElement({
	editor,
	saved,
}: {
	editor: EditorCore;
	saved: SavedElement;
}): Promise<void> {
	try {
		const projectId = editor.project.getActive().metadata.id;
		const [media] = await Promise.all([
			savedElements.loadMedia({ id: saved.id }),
			loadFonts({ families: getElementFontFamilies({ tracks: saved.tracks }) }),
		]);
		// The user may have left for another project in the meantime.
		if (editor.project.getActiveOrNull()?.metadata.id !== projectId) return;

		const commands: Command[] = [];
		const mediaIds = new Map<string, string>();
		for (const { id, ...asset } of media) {
			const existing = editor.media
				.getAssets()
				.find((item) => item.id === id || isSameFile(item, { id, ...asset }));
			if (existing) {
				mediaIds.set(id, existing.id);
				if (asset.url) URL.revokeObjectURL(asset.url);
				continue;
			}
			const command = new AddMediaAssetCommand({ projectId, asset });
			mediaIds.set(id, command.getAssetId());
			commands.push(command);
		}

		const time = editor.playback.getCurrentTime();
		const used = allTracks(saved.tracks).filter(
			({ elements }) => elements.length > 0,
		);
		const layers = placeLayers({
			tracks: saved.tracks,
			time,
			mediaIds,
			createId: generateUUID,
		});
		// One track's worth can fill a gap in the timeline. More than that has
		// an order of its own to keep, so it goes on top.
		const [only] = allTracks(layers).filter(({ elements }) => elements.length > 0);
		commands.push(
			used.length === 1
				? new PasteCommand({
						time: time as MediaTime,
						clipboardItems: only.elements.map(({ id, ...element }) => ({
							sourceElementId: id,
							trackId: only.id,
							trackType: only.type,
							element,
						})),
					})
				: new StackLayersCommand(layers),
		);
		editor.command.execute({ command: new BatchCommand(commands) });
	} catch (error) {
		console.error("Failed to add saved element:", error);
		toast.error(`Couldn't add "${saved.name}"`, {
			description: describeError(error),
		});
	}
}
