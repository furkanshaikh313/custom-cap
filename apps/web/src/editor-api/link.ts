import { EditorCore } from "@/core";
import { FileAnswer, type CommandContext } from "./command";
import {
	FILE_NAME_HEADER,
	STATUS_HEADER,
	type EditorRequest,
	type TabMessage,
} from "./protocol";
import { runCalls } from "./run";
import { useEditorApiStore } from "./store";

const TAB_URL = "/api/editor/tab";
const RETRY_MS = 3_000;

/** What the project looked like, to notice when the user changes something. */
function takeSnapshot(): unknown[] {
	const editor = EditorCore.getInstance();
	const project = editor.project.getActiveOrNull();
	return [
		project?.metadata.id,
		project?.metadata.name,
		project?.settings,
		editor.media.getAssets(),
		...(project
			? editor.scenes
					.getScenes()
					.flatMap(({ id, name, tracks, bookmarks }) => [id, name, tracks, bookmarks])
			: []),
	];
}

const isSame = (a: unknown[], b: unknown[]) =>
	a.length === b.length && a.every((item, index) => item === b[index]);

/**
 * Connects this tab to the editor API: requests come in over a stream, run one
 * after another in the editor the user is looking at, and are answered with a
 * request of their own.
 */
class EditorApiLink {
	private source: EventSource | null = null;
	private retry: ReturnType<typeof setTimeout> | null = null;
	private queue: Promise<void> = Promise.resolve();
	private running = new Map<string, AbortController>();
	private lastSeen: unknown[] | null = null;
	private navigate: CommandContext["navigate"] = (path) => location.assign(path);

	/** Pages hand over their router, so opening a project doesn't reload the tab. */
	setNavigate(navigate: CommandContext["navigate"]): void {
		this.navigate = navigate;
	}

	connect(): void {
		if (this.source || this.retry) return;
		const { setStatus } = useEditorApiStore.getState();
		setStatus("connecting");
		const source = new EventSource(TAB_URL);
		this.source = source;
		source.onopen = () => setStatus("connected");
		source.onerror = () => {
			setStatus("connecting");
			// The browser tries again by itself, unless the server refused.
			if (source.readyState !== EventSource.CLOSED) return;
			this.source = null;
			this.retry = setTimeout(() => {
				this.retry = null;
				this.connect();
			}, RETRY_MS);
		};
		source.onmessage = ({ data }) => this.receive(JSON.parse(data));
	}

	disconnect(status: "off" | "replaced" = "off"): void {
		this.source?.close();
		this.source = null;
		if (this.retry) clearTimeout(this.retry);
		this.retry = null;
		for (const controller of this.running.values()) controller.abort();
		useEditorApiStore.getState().setStatus(status);
	}

	private receive(message: TabMessage): void {
		switch (message.type) {
			case "replaced":
				this.disconnect("replaced");
				return;
			case "cancel":
				this.running.get(message.id)?.abort();
				return;
			case "request": {
				const controller = new AbortController();
				this.running.set(message.id, controller);
				this.queue = this.queue
					.then(() => this.handle({ ...message, signal: controller.signal }))
					.catch((error) => console.error("Editor API request failed:", error))
					.finally(() => this.running.delete(message.id));
			}
		}
	}

	private async handle({
		id,
		calls,
		isBatch,
		upload,
		signal,
	}: EditorRequest & { id: string; signal: AbortSignal }): Promise<void> {
		if (signal.aborted) return;
		const { setActivity } = useEditorApiStore.getState();
		const activity = { id, commands: calls.map(({ command }) => command) };
		setActivity({ ...activity, status: "running" });
		const wasChanged =
			this.lastSeen !== null && !isSame(this.lastSeen, takeSnapshot());
		try {
			const result = await runCalls({
				calls,
				isBatch,
				context: {
					editor: EditorCore.getInstance(),
					signal,
					file: upload ? await downloadUpload(upload) : null,
					navigate: this.navigate,
				},
			});
			setActivity({ ...activity, status: "done" });
			if (result instanceof FileAnswer) {
				await answer({ id, body: result.blob, fileName: result.name });
			} else {
				await answer({
					id,
					body: JSON.stringify({
						ok: true,
						result,
						...(wasChanged ? { changedSinceLastRequest: true } : {}),
					}),
				});
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			setActivity({ ...activity, status: "failed", error: message });
			await answer({
				id,
				status: 400,
				body: JSON.stringify({ ok: false, error: { message } }),
			});
		} finally {
			this.lastSeen = takeSnapshot();
		}
	}
}

async function downloadUpload({ id, name }: { id: string; name: string }): Promise<File> {
	const response = await fetch(`${TAB_URL}/upload?id=${id}`);
	if (!response.ok) throw new Error("The file didn't arrive");
	return new File([await response.blob()], name, { type: getFileType(name) });
}

/** Files on disk carry their type, uploads don't. */
const FILE_TYPES: Record<string, string> = {
	mp4: "video/mp4",
	m4v: "video/mp4",
	mov: "video/quicktime",
	webm: "video/webm",
	mkv: "video/x-matroska",
	avi: "video/x-msvideo",
	mp3: "audio/mpeg",
	m4a: "audio/mp4",
	aac: "audio/aac",
	wav: "audio/wav",
	ogg: "audio/ogg",
	opus: "audio/ogg",
	flac: "audio/flac",
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	gif: "image/gif",
	avif: "image/avif",
	bmp: "image/bmp",
	svg: "image/svg+xml",
};
const getFileType = (name: string) =>
	FILE_TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "";

async function answer({
	id,
	status = 200,
	body,
	fileName,
}: {
	id: string;
	status?: number;
	body: Blob | string;
	fileName?: string;
}): Promise<void> {
	await fetch(`${TAB_URL}?id=${id}`, {
		method: "POST",
		headers: {
			"Content-Type":
				typeof body === "string"
					? "application/json"
					: body.type || "application/octet-stream",
			[STATUS_HEADER]: String(status),
			...(fileName ? { [FILE_NAME_HEADER]: encodeURIComponent(fileName) } : {}),
		},
		body,
	});
}

export const editorApiLink = new EditorApiLink();
