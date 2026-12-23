import { z } from "zod";
import { BACKGROUND_BLUR_INTENSITY_PRESETS } from "@/background/blur";
import type { EditorCore } from "@/core";
import { floatToFrameRate } from "@/fps/utils";
import type { TProjectSettings } from "@/project/types";
import {
	CommandError,
	defineCommand,
	FileAnswer,
	type CommandContext,
} from "../command";
import { describeProject } from "../describe";
import { readSetting } from "../settings";
import { toSeconds } from "../time";

const LOAD_TIMEOUT_MS = 60_000;

async function listProjects(editor: EditorCore) {
	if (!editor.project.getIsInitialized()) await editor.project.loadAllProjects();
	return editor.project.getSavedProjects();
}

async function findProject({ editor, id }: { editor: EditorCore; id: string }) {
	const project = (await listProjects(editor)).find((item) => item.id === id);
	if (project) return project;
	throw new CommandError(`There is no project "${id}". project.list lists them.`);
}

/** Goes to a project the way a click on it does, and waits until it is there. */
async function goToProject({
	context: { editor, navigate, signal },
	id,
}: {
	context: CommandContext;
	id: string;
}) {
	const isOpen = () =>
		location.pathname === `/editor/${id}` &&
		editor.project.getActiveOrNull()?.metadata.id === id &&
		!editor.project.getIsLoading() &&
		editor.scenes.getActiveSceneOrNull() !== null;
	if (isOpen()) return;
	navigate(`/editor/${id}`);
	const deadline = Date.now() + LOAD_TIMEOUT_MS;
	while (!isOpen()) {
		if (signal.aborted || Date.now() > deadline) {
			throw new CommandError("The project didn't open in time");
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}

async function leaveProject(editor: EditorCore) {
	if (!editor.project.getActiveOrNull()) return;
	await editor.save.flush();
	await editor.project.prepareExit();
	editor.project.closeProject();
}

export const projectCommands = [
	defineCommand({
		name: "project.get",
		description:
			"The open project: size, frame rate, length, playhead, selection and open groups.",
		params: z.strictObject({}),
		run: ({ editor }) => describeProject(editor),
	}),
	defineCommand({
		name: "project.list",
		description: "Every project saved in this browser.",
		params: z.strictObject({}),
		isGlobal: true,
		run: async ({ editor }) => ({
			projects: (await listProjects(editor)).map((project) => ({
				id: project.id,
				name: project.name,
				duration: toSeconds(project.duration),
				updatedAt: project.updatedAt,
			})),
		}),
	}),
	defineCommand({
		name: "project.create",
		description: "Makes a new project and opens it.",
		params: z.strictObject({ name: z.string().trim().min(1) }),
		isGlobal: true,
		isStandalone: true,
		run: async (context, { name }) => {
			await leaveProject(context.editor);
			const id = await context.editor.project.createNewProject({ name });
			await goToProject({ context, id });
			return describeProject(context.editor);
		},
	}),
	defineCommand({
		name: "project.open",
		description: "Opens a project. Clears the undo history.",
		params: z.strictObject({ id: z.string() }),
		isGlobal: true,
		isStandalone: true,
		run: async (context, { id }) => {
			const { editor } = context;
			await findProject({ editor, id });
			if (editor.project.getActiveOrNull()?.metadata.id !== id) {
				await leaveProject(editor);
			}
			await goToProject({ context, id });
			return describeProject(editor);
		},
	}),
	defineCommand({
		name: "project.update",
		description:
			"Changes the project's canvas size, frame rate or background. A background is a color or a blurred copy of the video.",
		params: z.strictObject({
			width: z.number().int().min(16).max(7680).optional(),
			height: z.number().int().min(16).max(7680).optional(),
			fps: z.number().min(1).max(240).optional(),
			background: z
				.union([
					z.strictObject({ color: z.string() }),
					z.strictObject({
						blur: z
							.number()
							.min(1)
							.max(1000)
							.describe(
								`The panel offers ${BACKGROUND_BLUR_INTENSITY_PRESETS.map(({ value }) => value).join(", ")}`,
							),
					}),
				])
				.optional(),
		}),
		run: async ({ editor }, { width, height, fps, background }) => {
			const current = editor.project.getActive().settings;
			const settings: Partial<TProjectSettings> = {};
			if (width || height) {
				const size = {
					width: width ?? current.canvasSize.width,
					height: height ?? current.canvasSize.height,
				};
				settings.canvasSize = size;
				settings.canvasSizeMode = "custom";
				settings.lastCustomCanvasSize = size;
			}
			if (fps) settings.fps = floatToFrameRate(fps);
			if (background && "color" in background) {
				const color = readSetting({
					setting: {
						key: "background",
						label: "Background",
						type: "color",
						default: "#000000",
					},
					value: background.color,
				});
				settings.background = { type: "color", color: String(color) };
			} else if (background) {
				settings.background = { type: "blur", blurIntensity: background.blur };
			}
			if (Object.keys(settings).length > 0) {
				await editor.project.updateSettings({ settings });
			}
			return describeProject(editor);
		},
	}),
	defineCommand({
		name: "project.rename",
		description: "Renames a project. Leave out the id for the open one.",
		params: z.strictObject({
			id: z.string().optional(),
			name: z.string().trim().min(1),
		}),
		isGlobal: true,
		isStandalone: true,
		run: async ({ editor }, { id, name }) => {
			const target = id ?? editor.project.getActiveOrNull()?.metadata.id;
			if (!target) throw new CommandError("No project is open");
			await findProject({ editor, id: target });
			await editor.project.renameProject({ id: target, name });
			return { id: target, name };
		},
	}),
	defineCommand({
		name: "project.duplicate",
		description: "Copies a project. Doesn't open the copy.",
		params: z.strictObject({ id: z.string() }),
		isGlobal: true,
		isStandalone: true,
		run: async ({ editor }, { id }) => {
			await findProject({ editor, id });
			if (editor.project.getActiveOrNull()?.metadata.id === id) {
				await editor.save.flush();
			}
			const [copy] = await editor.project.duplicateProjects({ ids: [id] });
			return { id: copy };
		},
	}),
	defineCommand({
		name: "project.delete",
		description:
			"Deletes a project and its media for good. This can't be undone, so its exact name has to be given too. The open project can't be deleted.",
		params: z.strictObject({ id: z.string(), name: z.string() }),
		isGlobal: true,
		isStandalone: true,
		run: async ({ editor }, { id, name }) => {
			const project = await findProject({ editor, id });
			if (project.name !== name) {
				throw new CommandError(`That project is called "${project.name}"`);
			}
			if (editor.project.getActiveOrNull()?.metadata.id === id) {
				throw new CommandError("That project is open. Open another one first.");
			}
			await editor.project.deleteProjects({ ids: [id] });
			return { deleted: id };
		},
	}),
	defineCommand({
		name: "project.save",
		description:
			"Saves right now. The editor also does this by itself a moment after every change.",
		params: z.strictObject({}),
		isStandalone: true,
		run: async ({ editor }) => {
			await editor.save.flush();
			return { isSaved: !editor.save.getIsDirty() };
		},
	}),
	defineCommand({
		name: "project.exportFile",
		description:
			"Answers with a project file that has the project, its media and its fonts in it. Leave out the id for the open one.",
		params: z.strictObject({ id: z.string().optional() }),
		isGlobal: true,
		isStandalone: true,
		run: async ({ editor }, { id }) => {
			const target = id ?? editor.project.getActiveOrNull()?.metadata.id;
			if (!target) throw new CommandError("No project is open");
			const { blob, filename } = await editor.project.createProjectFile({
				id: target,
			});
			return new FileAnswer(blob, filename);
		},
	}),
	defineCommand({
		name: "project.importFile",
		description: "Adds the project in a project file. Doesn't open it.",
		params: z.strictObject({}),
		takesFile: true,
		isGlobal: true,
		isStandalone: true,
		run: async ({ editor, file }) => ({
			id: await editor.project.openProjectFile({ file: file as File }),
		}),
	}),
];
