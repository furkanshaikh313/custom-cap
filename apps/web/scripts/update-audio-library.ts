/**
 * Fills src/library/audio/included.json with the first tracks of each category,
 * through the running editor (bun run dev). It only asks for the categories that
 * are missing, because the music library allows few requests a day. Delete a
 * category from the file, or the whole file, to get it anew.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { MUSIC_CATEGORIES, SFX_CATEGORIES } from "../src/library/audio/types";

const FILE = new URL("../src/library/audio/included.json", import.meta.url);
const APP = process.env.EDITOR_URL ?? "http://localhost:3000";

interface List {
	kind: string;
	query: string;
	hasMore: boolean;
	items: unknown[];
}

const known: List[] = existsSync(FILE)
	? JSON.parse(readFileSync(FILE, "utf8"))
	: [];
const wanted = [
	...MUSIC_CATEGORIES.map(({ query }) => ({ kind: "music", query })),
	...SFX_CATEGORIES.map(({ query }) => ({ kind: "sfx", query })),
];

const lists: List[] = [];
let isLimited = false;
for (const { kind, query } of wanted) {
	const existing = known.find((l) => l.kind === kind && l.query === query);
	if (existing) {
		lists.push(existing);
		continue;
	}
	if (isLimited) continue;
	const params = new URLSearchParams({ kind, q: query });
	const response = await fetch(`${APP}/api/library/audio?${params}`);
	const body = await response.json();
	if (!response.ok) {
		isLimited ||= response.status === 429;
		console.log(`${kind} "${query}": ${body.error}`);
		continue;
	}
	console.log(`${kind} "${query}": ${body.items.length}`);
	if (body.items.length > 0) {
		lists.push({ kind, query, hasMore: body.hasMore, items: body.items });
	}
}
writeFileSync(FILE, `${JSON.stringify(lists, null, "\t")}\n`);
console.log(`${lists.length} of ${wanted.length} categories are included.`);
