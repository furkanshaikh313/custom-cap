/**
 * Runs editor API commands on the project that is open in the browser.
 * See docs/EDITOR_API.md.
 *
 *   bun scripts/editor.ts                                    lists the commands
 *   bun scripts/editor.ts timeline.get
 *   bun scripts/editor.ts elements.addText '{"text":"Hello"}'
 *   bun scripts/editor.ts batch @edits.json                  one undo step
 *   bun scripts/editor.ts media.import --file clip.mp4
 *   bun scripts/editor.ts frame.get '{"time":2}' --out frame.png
 *
 * Params can also come from a file (@edits.json) or from standard input (-).
 */
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";

const ACCESS_FILE = join(import.meta.dir, "..", ".editor-api.json");

function stop(message: string): never {
	console.error(message);
	process.exit(1);
}

async function readParams(given = "{}"): Promise<unknown> {
	const text =
		given === "-"
			? await Bun.stdin.text()
			: given.startsWith("@")
				? await readFile(given.slice(1), "utf8")
				: given;
	try {
		return JSON.parse(text);
	} catch (error) {
		return stop(`The params aren't valid JSON: ${(error as Error).message}`);
	}
}

const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: { file: { type: "string" }, out: { type: "string" } },
});
const [command = "commands.list", givenParams] = positionals;

const access = await readFile(ACCESS_FILE, "utf8").catch(() =>
	stop(
		"No editor is connected. Start the app, open the editor in a browser and turn on the API with the plug button at the top.",
	),
);
const { url, key } = JSON.parse(access) as { url: string; key: string };
const params = await readParams(givenParams);

function send(): Promise<Response> {
	const headers = { Authorization: `Bearer ${key}` };
	// Exports can take longer than requests normally may.
	const options = { method: "POST", timeout: false } as RequestInit;
	if (values.file) {
		const query = new URLSearchParams({
			command,
			name: basename(values.file),
			params: JSON.stringify(params),
		});
		return fetch(`${url}/api/editor/upload?${query}`, {
			...options,
			headers,
			body: Bun.file(values.file),
		});
	}
	return fetch(`${url}/api/editor/commands`, {
		...options,
		headers: { ...headers, "Content-Type": "application/json" },
		body: JSON.stringify(
			command === "batch" ? { batch: params } : { command, params },
		),
	});
}

const response = await send().catch(() =>
	stop(`Nothing answers at ${url}. Is the app running?`),
);

if (response.headers.get("content-type")?.includes("application/json")) {
	const answer = await response.json();
	if (!response.ok) stop(answer.error?.message ?? `Failed (${response.status})`);
	console.log(JSON.stringify(answer, null, 2));
} else if (response.ok) {
	const sent = response.headers.get("content-disposition")?.split("''")[1];
	const path = values.out ?? basename(decodeURIComponent(sent ?? "answer"));
	const bytes = await Bun.write(path, response);
	console.log(JSON.stringify({ ok: true, file: path, bytes }, null, 2));
} else {
	stop(`Failed (${response.status})`);
}
