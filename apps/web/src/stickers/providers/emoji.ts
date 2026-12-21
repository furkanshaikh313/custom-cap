import { buildStickerId, parseStickerId } from "../sticker-id";
import type {
	StickerBrowseResult,
	StickerItem,
	StickerProvider,
	StickerSearchResult,
} from "../types";

const EMOJI_PROVIDER_ID = "emoji";
const DEFAULT_SEARCH_LIMIT = 120;
/** Pinned release of googlefonts/noto-emoji, so images never change under a project. */
const NOTO_RELEASE = "v2026-09-24-unicode18_0";
const NOTO_BASE = `https://raw.githubusercontent.com/googlefonts/noto-emoji/${NOTO_RELEASE}/2D/png`;

export const EMOJI_LICENSE = {
	name: "Noto Color Emoji",
	license: "Apache-2.0",
	url: "https://github.com/googlefonts/noto-emoji",
} as const;

interface EmojiEntry {
	codepoints: string;
	name: string;
}

interface EmojiCategory {
	id: string;
	label: string;
	items: EmojiEntry[];
}

let categoriesPromise: Promise<EmojiCategory[]> | null = null;

/** The category data is large, so it is loaded on first use. */
function loadCategories(): Promise<EmojiCategory[]> {
	if (!categoriesPromise) {
		categoriesPromise = import("./emoji-data").then(({ EMOJI_CATEGORIES }) =>
			EMOJI_CATEGORIES.map((category) => ({
				id: category.id,
				label: category.label,
				items: category.items.map((item) => {
					const [codepoints, name] = item.split("|");
					return { codepoints, name };
				}),
			})),
		);
	}
	return categoriesPromise;
}

export function buildEmojiUrl({ codepoints, size = 512 }: { codepoints: string; size?: 32 | 72 | 128 | 512 }): string {
	return `${NOTO_BASE}/${size}/emoji_u${codepoints}.png`;
}

/** The emoji character itself, used as a search key. */
function toGlyph(codepoints: string): string {
	return String.fromCodePoint(...codepoints.split("_").map((cp) => Number.parseInt(cp, 16)));
}

function capitalise(name: string): string {
	return name.charAt(0).toUpperCase() + name.slice(1);
}

function toStickerItem(entry: EmojiEntry): StickerItem {
	return {
		id: buildStickerId({ providerId: EMOJI_PROVIDER_ID, providerValue: entry.codepoints }),
		provider: EMOJI_PROVIDER_ID,
		name: capitalise(entry.name),
		previewUrl: buildEmojiUrl({ codepoints: entry.codepoints, size: 128 }),
		metadata: { codepoints: entry.codepoints, license: EMOJI_LICENSE.license, source: EMOJI_LICENSE.name },
	};
}

function uniqueEntries(categories: EmojiCategory[]): EmojiEntry[] {
	const seen = new Set<string>();
	const all: EmojiEntry[] = [];
	for (const category of categories) {
		for (const entry of category.items) {
			if (seen.has(entry.codepoints)) continue;
			seen.add(entry.codepoints);
			all.push(entry);
		}
	}
	return all;
}

/** Search by name words, category name, or by pasting the emoji itself. */
export async function searchEmoji(query: string, limit = DEFAULT_SEARCH_LIMIT): Promise<StickerItem[]> {
	const categories = await loadCategories();
	const q = query.trim().toLowerCase();
	if (!q) return [];
	const category = categories.find((c) => c.label.toLowerCase() === q || c.id === q);
	if (category) return category.items.slice(0, limit).map(toStickerItem);
	const words = q.split(/\s+/);
	const scored: Array<{ entry: EmojiEntry; score: number }> = [];
	for (const entry of uniqueEntries(categories)) {
		if (toGlyph(entry.codepoints) === query.trim()) {
			scored.push({ entry, score: 100 });
			continue;
		}
		const name = entry.name.toLowerCase();
		if (!words.every((word) => name.includes(word))) continue;
		// Whole-word and leading matches first ("cat" before "category").
		const nameWords = name.split(/[\s:-]+/);
		const score = words.reduce(
			(sum, word) => sum + (nameWords.includes(word) ? 3 : 0) + (name.startsWith(word) ? 2 : 0),
			0,
		);
		scored.push({ entry, score });
	}
	scored.sort((a, b) => b.score - a.score || a.entry.name.length - b.entry.name.length);
	return scored.slice(0, limit).map(({ entry }) => toStickerItem(entry));
}

export const emojiProvider: StickerProvider = {
	id: EMOJI_PROVIDER_ID,
	async search({ query, options }): Promise<StickerSearchResult> {
		const items = await searchEmoji(query, options?.limit ?? DEFAULT_SEARCH_LIMIT);
		return { items, total: items.length, hasMore: false };
	},
	async browse({ options }): Promise<StickerBrowseResult> {
		const categories = await loadCategories();
		const limit = options?.limit;
		return {
			sections: categories.map((category) => ({
				id: `emoji-${category.id}`,
				title: category.label,
				items: (limit ? category.items.slice(0, limit) : category.items).map(toStickerItem),
				hasMore: limit ? category.items.length > limit : false,
				layout: "grid" as const,
			})),
		};
	},
	resolveUrl({ stickerId }): string {
		const { providerValue } = parseStickerId({ stickerId });
		return buildEmojiUrl({ codepoints: providerValue });
	},
};
