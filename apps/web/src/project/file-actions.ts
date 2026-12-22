import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { downloadBlob } from "@/utils/browser";

const describeError = (error: unknown) =>
	error instanceof Error ? error.message : undefined;

/** Downloads a project with everything it needs, to keep or send to someone. */
export async function saveProjectFile({
	editor,
	id,
}: {
	editor: EditorCore;
	id: string;
}): Promise<void> {
	const progress = toast.loading("Preparing the project file…");
	try {
		const { blob, filename, missingMedia } =
			await editor.project.createProjectFile({ id });
		downloadBlob({ blob, filename });
		if (missingMedia > 0) {
			toast.warning(`Saved ${filename}`, {
				id: progress,
				description:
					missingMedia === 1
						? "One media file it uses is gone, so it was left out."
						: `${missingMedia} media files it uses are gone, so they were left out.`,
			});
		} else {
			toast.success(`Saved ${filename}`, { id: progress });
		}
	} catch (error) {
		console.error("Failed to save project file:", error);
		toast.error("Couldn't save the project file", {
			id: progress,
			description: describeError(error),
		});
	}
}

/** Adds the project in a file to this browser. Returns its id, or null if that failed. */
export async function openProjectFile({
	editor,
	file,
}: {
	editor: EditorCore;
	file: File;
}): Promise<string | null> {
	const progress = toast.loading(`Opening ${file.name}…`);
	try {
		const id = await editor.project.openProjectFile({ file });
		toast.success(`Opened ${file.name}`, { id: progress });
		return id;
	} catch (error) {
		console.error("Failed to open project file:", error);
		toast.error(`Couldn't open ${file.name}`, {
			id: progress,
			description: describeError(error),
		});
		return null;
	}
}
