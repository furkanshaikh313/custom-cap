import type { EditorCore } from "@/core";
import { BatchCommand, type Command } from "@/commands";
import { AddMediaAssetCommand } from "@/commands/media";
import { InsertElementCommand } from "@/commands/timeline";
import { Command as BaseCommand, type CommandResult } from "@/commands/base-command";
import { EditorCore as EditorCoreClass } from "@/core";
import type { TProjectSettings } from "@/project/types";
import { buildDefaultEffectInstance } from "@/effects";
import { FILTER_TYPE_PREFIX } from "@/effects/definitions/filters";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import { buildElementFromMedia, buildTextElement } from "@/timeline/element-utils";
import type { CreateTimelineElement } from "@/timeline";
import { generateUUID } from "@/utils/id";
import { mediaTimeToSeconds, type MediaTime } from "@/wasm";
import { aspectToCanvas, planTemplate, type SlotMedia } from "./build";
import type { TemplateDefinition } from "./types";

/** What the user put in a slot: a new file, or media already in the project. */
export type SlotChoice =
	| { kind: "file"; file: File }
	| { kind: "asset"; asset: MediaAsset };

export interface ApplyTemplateResult {
	inserted: number;
	shortSlots: number[];
}

/**
 * Sets the canvas to the template's shape. It runs after the inserts because
 * inserting the first clip on an empty timeline resizes the canvas to that
 * clip; undo restores the settings from before the template, not that size.
 */
class SetTemplateCanvasCommand extends BaseCommand {
	constructor(
		private target: { width: number; height: number },
		private before: TProjectSettings,
	) {
		super();
	}

	execute(): CommandResult | undefined {
		const editor = EditorCoreClass.getInstance();
		const project = editor.project.getActive();
		if (!project) return;
		editor.project.setActiveProject({
			project: {
				...project,
				settings: { ...project.settings, canvasSize: this.target, canvasSizeMode: "preset" },
			},
		});
		editor.save.markDirty();
	}

	undo(): void {
		const editor = EditorCoreClass.getInstance();
		const project = editor.project.getActive();
		if (!project) return;
		editor.project.setActiveProject({ project: { ...project, settings: this.before } });
		editor.save.markDirty();
	}
}

function isTimelineEmpty(editor: EditorCore): boolean {
	const tracks = editor.scenes.getActiveScene().tracks;
	return (
		tracks.main.elements.length === 0 &&
		tracks.overlay.every((track) => track.elements.length === 0) &&
		tracks.audio.every((track) => track.elements.length === 0)
	);
}

/**
 * Puts a template on the timeline: imports the chosen files, appends the
 * slots to the end of the main track, and adds the text on text tracks. On an
 * empty timeline the canvas switches to the template's aspect ratio. One undo
 * step removes all of it.
 */
export async function applyTemplate({
	editor,
	template,
	choices,
	textOverrides,
}: {
	editor: EditorCore;
	template: TemplateDefinition;
	choices: Array<SlotChoice | null>;
	textOverrides: Array<string | undefined>;
}): Promise<ApplyTemplateResult> {
	const project = editor.project.getActive();
	if (!project) throw new Error("No project is open");

	const commands: Command[] = [];

	const files = choices.flatMap((choice) => (choice?.kind === "file" ? [choice.file] : []));
	const processed = files.length > 0 ? await processMediaAssets({ files }) : [];
	if (processed.length !== files.length) {
		throw new Error("Some files could not be imported");
	}

	let fileIndex = 0;
	const media: Array<SlotMedia | null> = choices.map((choice) => {
		if (!choice) return null;
		let asset: Pick<MediaAsset, "name" | "type" | "width" | "height" | "duration">;
		let mediaId: string;
		if (choice.kind === "file") {
			const processedAsset = processed[fileIndex++];
			const command = new AddMediaAssetCommand({
				projectId: project.metadata.id,
				asset: processedAsset,
			});
			commands.push(command);
			mediaId = command.getAssetId();
			asset = processedAsset;
		} else {
			mediaId = choice.asset.id;
			asset = choice.asset;
		}
		if (asset.type !== "video" && asset.type !== "image") return null;
		return {
			mediaId,
			mediaType: asset.type,
			name: asset.name,
			width: asset.width,
			height: asset.height,
			durationSeconds: asset.type === "video" ? asset.duration : undefined,
		};
	});

	let canvas = project.settings.canvasSize;
	let canvasCommand: Command | null = null;
	const tracks = editor.scenes.getActiveScene().tracks;
	if (isTimelineEmpty(editor)) {
		canvas = aspectToCanvas(template.aspect);
		canvasCommand = new SetTemplateCanvasCommand(canvas, project.settings);
	}

	const mainEnd = tracks.main.elements.reduce(
		(end, element) => Math.max(end, element.startTime + element.duration),
		0,
	);
	const plan = planTemplate({
		template,
		media,
		textOverrides,
		canvas,
		startSeconds: mediaTimeToSeconds({ time: mainEnd as MediaTime }),
		nextId: generateUUID,
	});

	for (const visual of plan.visuals) {
		const base = buildElementFromMedia({
			mediaId: visual.media.mediaId,
			mediaType: visual.media.mediaType,
			name: visual.media.name,
			duration: visual.duration,
			startTime: visual.startTime,
		});
		const element = {
			...base,
			duration: visual.duration,
			trimStart: visual.trimStart,
			trimEnd: visual.trimEnd,
			...(visual.sourceDuration !== undefined ? { sourceDuration: visual.sourceDuration } : {}),
			params: { ...base.params, ...visual.params },
			...(visual.animations ? { animations: visual.animations } : {}),
			...(visual.filter
				? { effects: [buildDefaultEffectInstance({ effectType: `${FILTER_TYPE_PREFIX}${visual.filter}` })] }
				: {}),
			...(visual.transitionIn ? { transitionIn: visual.transitionIn } : {}),
		} as CreateTimelineElement;
		commands.push(
			new InsertElementCommand({
				element,
				placement: { mode: "explicit", trackId: tracks.main.id },
			}),
		);
	}

	for (const text of plan.texts) {
		const element = buildTextElement({
			raw: { name: text.name, duration: text.duration, params: text.params },
			startTime: text.startTime,
		});
		if (text.animations) {
			(element as { animations?: unknown }).animations = text.animations;
		}
		commands.push(
			new InsertElementCommand({ element, placement: { mode: "auto", trackType: "text" } }),
		);
	}

	if (canvasCommand) commands.push(canvasCommand);
	editor.command.execute({ command: new BatchCommand(commands) });
	return {
		inserted: plan.visuals.length + plan.texts.length,
		shortSlots: plan.visuals.filter((visual) => visual.short).map((visual) => visual.slotIndex),
	};
}
