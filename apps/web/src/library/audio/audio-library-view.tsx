"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";
import {
	Copy01Icon,
	FavouriteIcon,
	Loading03Icon,
	PauseIcon,
	PlayIcon,
	PlusSignIcon,
	Search01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { collectProjectCredits, useLibraryAudioStore } from "./store";
import {
	type LibraryAudioItem,
	type LibraryAudioKind,
	type LibraryCategory,
	MUSIC_CATEGORIES,
	SFX_CATEGORIES,
} from "./types";

type Section = "music" | "sfx" | "yours" | "copyright";

const SECTIONS: Array<{ id: Section; label: string }> = [
	{ id: "music", label: "Music" },
	{ id: "sfx", label: "Sound effects" },
	{ id: "yours", label: "Yours" },
	{ id: "copyright", label: "Copyright" },
];

/** CapCut-style Audio panel: Music, Sound effects, Yours (saved) and Copyright (credits). */
export function AudioLibraryView() {
	const [section, setSection] = useState<Section>("music");
	const stopPreview = useLibraryAudioStore((s) => s.stopPreview);
	useEffect(() => stopPreview, [stopPreview]);

	return (
		<div className="flex h-full min-h-0 flex-col" data-audio-library>
			<nav className="flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-1.5 [scrollbar-width:none]">
				{SECTIONS.map((item) => (
					<button
						key={item.id}
						type="button"
						data-audio-section={item.id}
						onClick={() => setSection(item.id)}
						className={cn(
							"shrink-0 rounded-md px-2 py-1 text-xs whitespace-nowrap",
							section === item.id ? "bg-accent text-primary" : "text-muted-foreground hover:bg-accent/60",
						)}
					>
						{item.label}
					</button>
				))}
			</nav>
			<div className="flex min-h-0 min-w-0 flex-1 flex-col">
				{section === "music" && <LibrarySearch kind="music" categories={MUSIC_CATEGORIES} placeholder="Search songs or artists" />}
				{section === "sfx" && <LibrarySearch kind="sfx" categories={SFX_CATEGORIES} placeholder="Search sound effects" />}
				{section === "yours" && <FavouritesList />}
				{section === "copyright" && <CreditsList />}
			</div>
		</div>
	);
}

function LibrarySearch({
	kind,
	categories,
	placeholder,
}: {
	kind: LibraryAudioKind;
	categories: LibraryCategory[];
	placeholder: string;
}) {
	const state = useLibraryAudioStore((s) => s.searches[kind]);
	const search = useLibraryAudioStore((s) => s.search);
	const loadMore = useLibraryAudioStore((s) => s.loadMore);
	const [text, setText] = useState("");
	const activeCategory = categories.find((c) => c.query === state.query);

	// Open on the first category, like CapCut's default list.
	useEffect(() => {
		if (!state.query && !state.loading) void search(kind, categories[0].query);
	}, [kind, categories, search, state.query, state.loading]);

	const sentinel = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const node = sentinel.current;
		if (!node) return;
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((e) => e.isIntersecting)) void loadMore(kind);
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, [kind, loadMore]);

	return (
		<>
			<form
				className="flex items-center gap-2 p-2"
				onSubmit={(event) => {
					event.preventDefault();
					if (text.trim()) void search(kind, text);
				}}
			>
				<div className="relative flex-1">
					<HugeiconsIcon icon={Search01Icon} className="text-muted-foreground absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
					<Input
						value={text}
						onChange={(event) => setText(event.target.value)}
						placeholder={placeholder}
						className="h-8 pl-7 text-xs"
						data-audio-search={kind}
					/>
				</div>
			</form>
			<div className="flex shrink-0 gap-1 overflow-x-auto px-2 pb-2 [scrollbar-width:none]">
				{categories.map((category) => (
					<button
						key={category.id}
						type="button"
						data-audio-category={category.id}
						onClick={() => {
							setText("");
							void search(kind, category.query);
						}}
						className={cn(
							"shrink-0 rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap",
							activeCategory?.id === category.id ? "border-primary text-primary" : "text-muted-foreground hover:text-foreground",
						)}
					>
						{category.label}
					</button>
				))}
			</div>
			<ScrollArea className="min-h-0 flex-1">
				<div className="flex flex-col gap-1 px-2 pb-3">
					{state.error && <p className="text-muted-foreground p-4 text-center text-xs">{state.error}</p>}
					{!state.error && !state.loading && state.items.length === 0 && state.query && (
						<p className="text-muted-foreground p-4 text-center text-xs">Nothing found for "{state.query}"</p>
					)}
					{state.items.map((item) => (
						<AudioRow key={item.id} item={item} />
					))}
					{state.loading && (
						<div className="text-muted-foreground flex justify-center p-3">
							<HugeiconsIcon icon={Loading03Icon} className="size-4 animate-spin" />
						</div>
					)}
					<div ref={sentinel} className="h-1" />
				</div>
			</ScrollArea>
		</>
	);
}

function formatDuration(seconds: number | null): string {
	if (!seconds) return "";
	const s = Math.round(seconds);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function AudioRow({ item }: { item: LibraryAudioItem }) {
	const playingId = useLibraryAudioStore((s) => s.playingId);
	const addingId = useLibraryAudioStore((s) => s.addingId);
	const favourites = useLibraryAudioStore((s) => s.favourites);
	const togglePreview = useLibraryAudioStore((s) => s.togglePreview);
	const toggleFavourite = useLibraryAudioStore((s) => s.toggleFavourite);
	const addToTimeline = useLibraryAudioStore((s) => s.addToTimeline);
	const isPlaying = playingId === item.id;
	const isAdding = addingId === item.id;
	const isFavourite = favourites.some((f) => f.id === item.id);

	return (
		<div className="group hover:bg-accent/50 flex items-center gap-2 rounded-md p-1" data-audio-item={item.id}>
			<button
				type="button"
				onClick={() => togglePreview(item)}
				className="bg-accent flex size-9 shrink-0 items-center justify-center rounded-md"
				aria-label={isPlaying ? "Pause preview" : "Play preview"}
			>
				<HugeiconsIcon icon={isPlaying ? PauseIcon : PlayIcon} className="size-4" />
			</button>
			<div className="min-w-0 flex-1">
				<p className="truncate text-xs font-medium" title={item.title}>
					{item.title}
				</p>
				<p className="text-muted-foreground truncate text-[11px]" title={item.attribution}>
					{item.creator} · {formatDuration(item.durationSeconds)} · {item.license}
				</p>
			</div>
			<Button
				variant="text"
				size="icon"
				className={cn("w-auto", isFavourite ? "text-red-500" : "text-muted-foreground")}
				onClick={() => toggleFavourite(item)}
				aria-label={isFavourite ? "Remove from Yours" : "Save to Yours"}
			>
				<HugeiconsIcon icon={FavouriteIcon} className={cn("size-4", isFavourite && "fill-current")} />
			</Button>
			<Button
				variant="text"
				size="icon"
				className="text-muted-foreground hover:text-foreground w-auto"
				onClick={() => void addToTimeline(item)}
				disabled={isAdding}
				aria-label="Add to timeline"
				data-audio-add={item.id}
			>
				<HugeiconsIcon icon={isAdding ? Loading03Icon : PlusSignIcon} className={cn("size-4", isAdding && "animate-spin")} />
			</Button>
		</div>
	);
}

function FavouritesList() {
	const favourites = useLibraryAudioStore((s) => s.favourites);
	return (
		<ScrollArea className="min-h-0 flex-1">
			<div className="flex flex-col gap-1 p-2">
				{favourites.length === 0 ? (
					<p className="text-muted-foreground p-4 text-center text-xs">Tracks you save with the heart show up here.</p>
				) : (
					favourites.map((item) => <AudioRow key={item.id} item={item} />)
				)}
			</div>
		</ScrollArea>
	);
}

/** Licenses of every library track in the project, ready to paste into a description. */
function CreditsList() {
	const tracks = useEditor((editor) => editor.scenes.getActiveScene()?.tracks);
	const credits = useMemo(() => (tracks ? collectProjectCredits(tracks) : []), [tracks]);
	const text = credits.map((c) => c.attribution).join("\n");

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-2 p-2" data-audio-credits={credits.length}>
			<p className="text-muted-foreground text-xs">
				Library music and sound effects are CC0, CC BY or public domain. CC BY tracks need the credit
				below wherever you publish the video.
			</p>
			<ScrollArea className="min-h-0 flex-1 rounded-md border">
				<div className="flex flex-col gap-2 p-2">
					{credits.length === 0 ? (
						<p className="text-muted-foreground p-2 text-center text-xs">No library tracks in this project yet.</p>
					) : (
						credits.map((credit) => (
							<div key={credit.attribution} className="text-xs">
								<p className="font-medium">{credit.title}</p>
								<p className="text-muted-foreground">
									{credit.creator} · {credit.license} · {credit.source}
								</p>
							</div>
						))
					)}
				</div>
			</ScrollArea>
			<Button
				size="sm"
				variant="secondary"
				disabled={credits.length === 0}
				onClick={() => {
					void navigator.clipboard.writeText(text).then(
						() => toast.success("Credits copied"),
						() => toast.error("Couldn't copy"),
					);
				}}
			>
				<HugeiconsIcon icon={Copy01Icon} className="size-4" /> Copy credits
			</Button>
		</div>
	);
}
