"use client";

import { create } from "zustand";
import { toast } from "sonner";
import { EditorCore } from "@/core";
import { collectElementsDeep } from "@/groups/tree";
import { buildLibraryAudioElement } from "@/timeline/element-utils";
import type { LibraryCredit, SceneTracks } from "@/timeline";
import { mediaTimeFromSeconds, type MediaTime } from "@/wasm";
import { getLibraryFile } from "./files";
import type { LibraryAudioItem, LibraryAudioKind } from "./types";

const FAVOURITES_KEY = "opencut.library-audio-favourites";

interface SearchState {
	query: string;
	items: LibraryAudioItem[];
	page: number;
	hasMore: boolean;
	loading: boolean;
	error: string | null;
}

const emptySearch = (query = ""): SearchState => ({
	query,
	items: [],
	page: 0,
	hasMore: false,
	loading: false,
	error: null,
});

interface LibraryAudioState {
	searches: Record<LibraryAudioKind, SearchState>;
	favourites: LibraryAudioItem[];
	playingId: string | null;
	addingId: string | null;
	search: (kind: LibraryAudioKind, query: string) => Promise<void>;
	loadMore: (kind: LibraryAudioKind) => Promise<void>;
	togglePreview: (item: LibraryAudioItem) => void;
	stopPreview: () => void;
	toggleFavourite: (item: LibraryAudioItem) => void;
	isFavourite: (id: string) => boolean;
	addToTimeline: (item: LibraryAudioItem) => Promise<boolean>;
}

function readFavourites(): LibraryAudioItem[] {
	if (typeof localStorage === "undefined") return [];
	try {
		const parsed = JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]");
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

function writeFavourites(items: LibraryAudioItem[]) {
	try {
		localStorage.setItem(FAVOURITES_KEY, JSON.stringify(items));
	} catch {
		// Storage full or blocked: favourites stay for this session only.
	}
}

export function toCredit(item: LibraryAudioItem): LibraryCredit {
	return {
		title: item.title,
		creator: item.creator,
		license: item.license,
		licenseUrl: item.licenseUrl,
		landingUrl: item.landingUrl,
		attribution: item.attribution,
		source: item.source,
	};
}

/** Downloads a track and makes a clip of it. */
export async function buildLibraryClip({
	item,
	startTime,
}: {
	item: LibraryAudioItem;
	startTime: MediaTime;
}) {
	const file = await getLibraryFile(item.url);
	const audioContext = new AudioContext();
	const buffer = await audioContext.decodeAudioData(await file.arrayBuffer());
	void audioContext.close();
	return {
		...buildLibraryAudioElement({
			sourceUrl: item.url,
			name: item.title,
			duration: mediaTimeFromSeconds({ seconds: buffer.duration }),
			startTime,
			buffer,
		}),
		credit: toCredit(item),
	};
}

interface LibraryPage {
	items: LibraryAudioItem[];
	hasMore: boolean;
}

const pages = new Map<string, Promise<LibraryPage>>();

/** Going back to a category or an earlier search doesn't ask again. */
export function fetchPage(
	kind: LibraryAudioKind,
	query: string,
	page: number,
): Promise<LibraryPage> {
	const key = JSON.stringify([kind, query, page]);
	const known = pages.get(key);
	if (known) return known;
	const loading = loadPage(kind, query, page);
	pages.set(key, loading);
	loading.catch(() => pages.delete(key));
	return loading;
}

async function loadPage(
	kind: LibraryAudioKind,
	query: string,
	page: number,
): Promise<LibraryPage> {
	if (page === 1) {
		// The categories come with the app: no waiting, and no daily limit.
		const { default: included } = await import("./included.json");
		const list = included.find((l) => l.kind === kind && l.query === query);
		if (list) {
			const items = list.items.map((item) => ({ ...item, kind }));
			return { items, hasMore: list.hasMore };
		}
	}
	const params = new URLSearchParams({ q: query, kind, page: String(page) });
	const response = await fetch(`/api/library/audio?${params}`);
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(body.error ?? "Library is unavailable");
	return body as LibraryPage;
}

let previewAudio: HTMLAudioElement | null = null;
const searchVersion: Record<LibraryAudioKind, number> = { music: 0, sfx: 0 };

export const useLibraryAudioStore = create<LibraryAudioState>()((set, get) => ({
	searches: { music: emptySearch(), sfx: emptySearch() },
	favourites: readFavourites(),
	playingId: null,
	addingId: null,

	search: async (kind, query) => {
		const trimmed = query.trim();
		const version = ++searchVersion[kind];
		set((state) => ({
			searches: { ...state.searches, [kind]: { ...emptySearch(trimmed), loading: !!trimmed } },
		}));
		if (!trimmed) return;
		try {
			const { items, hasMore } = await fetchPage(kind, trimmed, 1);
			if (version !== searchVersion[kind]) return;
			set((state) => ({
				searches: {
					...state.searches,
					[kind]: { query: trimmed, items: items.map((i) => ({ ...i, kind })), page: 1, hasMore, loading: false, error: null },
				},
			}));
		} catch (error) {
			if (version !== searchVersion[kind]) return;
			set((state) => ({
				searches: {
					...state.searches,
					[kind]: { ...emptySearch(trimmed), error: error instanceof Error ? error.message : "Search failed" },
				},
			}));
		}
	},

	loadMore: async (kind) => {
		const current = get().searches[kind];
		if (current.loading || !current.hasMore || !current.query) return;
		const version = searchVersion[kind];
		set((state) => ({ searches: { ...state.searches, [kind]: { ...current, loading: true } } }));
		try {
			const { items, hasMore } = await fetchPage(kind, current.query, current.page + 1);
			if (version !== searchVersion[kind]) return;
			const seen = new Set(current.items.map((i) => i.id));
			set((state) => ({
				searches: {
					...state.searches,
					[kind]: {
						...current,
						items: [...current.items, ...items.filter((i) => !seen.has(i.id)).map((i) => ({ ...i, kind }))],
						page: current.page + 1,
						hasMore,
						loading: false,
					},
				},
			}));
		} catch {
			if (version !== searchVersion[kind]) return;
			set((state) => ({ searches: { ...state.searches, [kind]: { ...current, loading: false, hasMore: false } } }));
		}
	},

	togglePreview: (item) => {
		if (get().playingId === item.id) {
			get().stopPreview();
			return;
		}
		previewAudio?.pause();
		previewAudio = new Audio(item.url);
		previewAudio.addEventListener("ended", () => set({ playingId: null }));
		previewAudio.play().catch(() => {
			toast.error("Couldn't play this preview");
			set({ playingId: null });
		});
		set({ playingId: item.id });
	},

	stopPreview: () => {
		previewAudio?.pause();
		previewAudio = null;
		set({ playingId: null });
	},

	toggleFavourite: (item) => {
		const favourites = get().favourites;
		const next = favourites.some((f) => f.id === item.id)
			? favourites.filter((f) => f.id !== item.id)
			: [item, ...favourites];
		writeFavourites(next);
		set({ favourites: next });
	},

	isFavourite: (id) => get().favourites.some((f) => f.id === id),

	addToTimeline: async (item) => {
		set({ addingId: item.id });
		try {
			const editor = EditorCore.getInstance();
			const element = await buildLibraryClip({
				item,
				startTime: editor.playback.getCurrentTime(),
			});
			editor.timeline.insertElement({ placement: { mode: "auto", trackType: "audio" }, element });
			return true;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Couldn't add this track");
			return false;
		} finally {
			set({ addingId: null });
		}
	},
}));

/** Every library credit used in the scene's tracks, without duplicates. */
export function collectProjectCredits(tracks: SceneTracks): LibraryCredit[] {
	const byAttribution = new Map<string, LibraryCredit>();
	for (const element of collectElementsDeep(tracks)) {
		if (element.type !== "audio") continue;
		const { credit } = element;
		if (credit) byAttribution.set(credit.attribution, credit);
	}
	return [...byAttribution.values()];
}
