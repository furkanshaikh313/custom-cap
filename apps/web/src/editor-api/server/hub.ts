import { randomUUID } from "node:crypto";
import {
	FILE_NAME_HEADER,
	STATUS_HEADER,
	type EditorRequest,
	type TabMessage,
} from "../protocol";
import { fail } from "./access";

/** Proxies and browsers drop connections that stay quiet. */
const HEARTBEAT_MS = 15_000;
/** A tab that reloads, or a computer that wakes up, is back within this time. */
const RECONNECT_MS = 10_000;

interface Tab {
	send(message: TabMessage): void;
	close(): void;
	waiting: Map<string, (answer: Response) => void>;
}

interface Hub {
	/** The tab that connected last. There is one at a time. */
	tab: Tab | null;
	/** When the last one left. */
	leftAt: number;
	uploads: Map<string, ReadableStream<Uint8Array>>;
}

/** Each route is bundled separately, so what they share has to live here. */
const keep = globalThis as typeof globalThis & { __editorApiHub?: Hub };
keep.__editorApiHub ??= { tab: null, leftAt: 0, uploads: new Map() };
const hub = keep.__editorApiHub;

/** Keeps a connection open that the tab receives its requests through. */
export function connectTab({ signal }: { signal: AbortSignal }): Response {
	const encoder = new TextEncoder();
	let disconnect = () => {};
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const write = (text: string) => {
				try {
					controller.enqueue(encoder.encode(text));
				} catch {
					disconnect();
				}
			};
			const heartbeat = setInterval(() => write(": still here\n\n"), HEARTBEAT_MS);
			const tab: Tab = {
				send: (message) => write(`data: ${JSON.stringify(message)}\n\n`),
				close: () => disconnect(),
				waiting: new Map(),
			};
			disconnect = () => {
				clearInterval(heartbeat);
				if (hub.tab === tab) {
					hub.tab = null;
					hub.leftAt = Date.now();
				}
				for (const answer of tab.waiting.values()) {
					answer(
						fail({
							status: 503,
							message:
								"The editor's tab was closed or reloaded before it finished. Check the project before trying again.",
						}),
					);
				}
				tab.waiting.clear();
				try {
					controller.close();
				} catch {
					// Closed already.
				}
			};
			const previous = hub.tab;
			hub.tab = tab;
			previous?.send({ type: "replaced" });
			previous?.close();
			write(": connected\n\n");
		},
		cancel: () => disconnect(),
	});
	signal.addEventListener("abort", () => disconnect(), { once: true });
	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache, no-transform",
		},
	});
}

/** The connected tab, or one that is just reconnecting. */
async function findTab(signal: AbortSignal): Promise<Tab | null> {
	while (
		!hub.tab &&
		!signal.aborted &&
		Date.now() - hub.leftAt < RECONNECT_MS
	) {
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return hub.tab;
}

/** Has the tab carry out a request, and returns its answer. */
export async function askTab({
	request,
	file,
	signal,
}: {
	request: Omit<EditorRequest, "upload">;
	file?: { name: string; data: ReadableStream<Uint8Array> };
	signal: AbortSignal;
}): Promise<Response> {
	const tab = await findTab(signal);
	if (!tab) {
		return fail({
			status: 503,
			message:
				"No editor is connected. Open the editor in a browser and turn on the API with the plug button at the top.",
		});
	}
	const gone = () => fail({ status: 499, message: "The request was cancelled" });
	if (signal.aborted) return gone();
	const id = randomUUID();
	if (file) hub.uploads.set(id, file.data);
	let cancel = () => {};
	try {
		return await new Promise<Response>((resolve) => {
			tab.waiting.set(id, resolve);
			cancel = () => {
				tab.send({ type: "cancel", id });
				// Nobody reads the answer any more, so the tab would never get it sent.
				tab.waiting.delete(id);
				resolve(gone());
			};
			signal.addEventListener("abort", cancel, { once: true });
			tab.send({
				type: "request",
				id,
				...request,
				...(file ? { upload: { id, name: file.name } } : {}),
			});
		});
	} finally {
		signal.removeEventListener("abort", cancel);
		tab.waiting.delete(id);
		hub.uploads.delete(id);
	}
}

/** Gives the tab the file that came with a request. Only once. */
export function takeUpload({
	id,
}: {
	id: string;
}): ReadableStream<Uint8Array> | null {
	const data = hub.uploads.get(id) ?? null;
	hub.uploads.delete(id);
	return data;
}

/** Passes the tab's answer on as it comes in, so exports aren't held in memory. */
export async function answerRequest({
	id,
	request,
}: {
	id: string;
	request: Request;
}): Promise<boolean> {
	const answer = hub.tab?.waiting.get(id);
	if (!answer) return false;
	hub.tab?.waiting.delete(id);
	const headers = new Headers({
		"Content-Type": request.headers.get("content-type") ?? "application/json",
		"Cache-Control": "no-store",
	});
	const fileName = request.headers.get(FILE_NAME_HEADER);
	if (fileName) {
		headers.set("Content-Disposition", `attachment; filename*=UTF-8''${fileName}`);
	}
	const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
	answer(
		new Response(readable, {
			status: Number(request.headers.get(STATUS_HEADER)) || 200,
			headers,
		}),
	);
	try {
		await request.body?.pipeTo(writable);
	} catch {
		// Whoever asked has gone.
	}
	return true;
}
