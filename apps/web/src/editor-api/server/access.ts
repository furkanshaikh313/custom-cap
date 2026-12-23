import { randomBytes, timingSafeEqual } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { webEnv } from "@/env/web";

/**
 * The API controls a tab in the user's own browser, so it only answers this
 * computer. Programs prove they can read the user's files by sending the key
 * from ACCESS_FILE. The editor's page is recognised by its origin instead, and
 * never gets the key.
 */
const ACCESS_FILE = ".editor-api.json";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const keep = globalThis as typeof globalThis & { __editorApiKey?: string };

/** The same key for as long as the server runs. */
function getKey(): string {
	keep.__editorApiKey ??= randomBytes(32).toString("hex");
	return keep.__editorApiKey;
}

export async function writeAccessFile({ url }: { url: string }): Promise<void> {
	await writeFile(
		join(/* turbopackIgnore: true */ process.cwd(), ACCESS_FILE),
		`${JSON.stringify({ url, key: getKey() }, null, "\t")}\n`,
		{ mode: 0o600 },
	);
}

/** Null when the API is off or the request isn't addressed to this computer. */
function getLocalOrigin(request: Request): string | null {
	const isOn = webEnv.NODE_ENV === "development" || webEnv.EDITOR_API === "on";
	const host = request.headers.get("host");
	if (!isOn || !host) return null;
	// A site can point its own name at this computer, but can't fake the Host header.
	return LOCAL_HOSTS.has(host.replace(/:\d+$/, "")) ? `http://${host}` : null;
}

export function fail({
	status,
	message,
}: {
	status: number;
	message: string;
}): Response {
	return Response.json({ ok: false, error: { message } }, { status });
}

/** For programs. Returns the refusal, or null when the request may go on. */
export function refuseProgram(request: Request): Response | null {
	if (!getLocalOrigin(request)) return fail({ status: 404, message: "Not found" });
	const given = Buffer.from(
		request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "",
	);
	const key = Buffer.from(getKey());
	if (given.length === key.length && timingSafeEqual(given, key)) return null;
	return fail({
		status: 401,
		message: `Send "Authorization: Bearer <key>" with the key from apps/web/${ACCESS_FILE}`,
	});
}

/** For the editor's own page. Its address, or null when the request isn't from it. */
export function getPageOrigin(request: Request): string | null {
	return request.headers.get("sec-fetch-site") === "same-origin"
		? getLocalOrigin(request)
		: null;
}
