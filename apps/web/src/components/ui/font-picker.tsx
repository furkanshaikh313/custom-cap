"use client";

import { useState, useMemo, useRef, useEffect, useCallback, type CSSProperties } from "react";
import { List, type RowComponentProps } from "react-window";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { loadFullFont } from "@/fonts/google-fonts";
import { customFonts } from "@/fonts/custom-fonts";
import { useFavoriteFonts } from "@/fonts/favorite-fonts";
import { FONT_FILE_EXTENSIONS } from "@/fonts/font-file";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import { useCustomFonts } from "@/fonts/use-custom-fonts";
import type { FontAtlas, FontAtlasEntry } from "@/fonts/types";
import { useFontAtlas } from "@/fonts/use-font-atlas";
import { cn } from "@/utils/ui";
import { ChevronDown, Search, Star, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { TextIcon } from "@hugeicons/core-free-icons";

const FONT_TABS = [
	{ key: "all", label: "All fonts" },
	{ key: "my-fonts", label: "My fonts" },
	{ key: "favorites", label: "Favorites" },
] as const;

type FontTab = (typeof FONT_TABS)[number]["key"];

const ROW_HEIGHT = 40;
const PREVIEW_SCALE = 0.8;
const LIST_WIDTH = 288;
const MAX_LIST_HEIGHT = 288;
const OVERSCAN = 15;

interface FontPickerProps {
	defaultValue?: string;
	onValueChange?: (value: string) => void;
	className?: string;
}

export function FontPicker({
	defaultValue,
	onValueChange,
	className,
}: FontPickerProps) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [activeTab, setActiveTab] = useState<FontTab>("all");
	const searchInputRef = useRef<HTMLInputElement>(null);
	const { atlas, status, fontNames, retry: handleRetry } = useFontAtlas({ open });
	const customFamilies = useCustomFonts();
	const { families: favorites, toggle: toggleFavorite } = useFavoriteFonts();
	const fileInputRef = useRef<HTMLInputElement>(null);

	const tabFonts = useMemo(() => {
		if (activeTab === "my-fonts") return customFamilies;
		const sorted = (names: string[]) =>
			[...new Set(names)].sort((a, b) => a.localeCompare(b));
		if (activeTab === "favorites") return sorted(favorites);
		return customFamilies.length > 0
			? sorted([...fontNames, ...customFamilies])
			: fontNames;
	}, [activeTab, customFamilies, favorites, fontNames]);

	const typedName = search.trim();
	const filteredFonts = useMemo(() => {
		if (!typedName) return tabFonts;
		const query = typedName.toLowerCase();
		return tabFonts.filter((name) => name.toLowerCase().includes(query));
	}, [tabFonts, typedName]);
	// Only the full list waits for the previews that come with the app.
	const needsAtlas = activeTab === "all";
	const isReady = !needsAtlas || status === "idle";

	const handleImport = async (files: File[]) => {
		const { families, failed } = await customFonts.import({
			files: files.map((file) => ({ name: file.name, data: file })),
		});
		if (families.length > 0) {
			toast.success(
				families.length === 1
					? `Added ${families[0]}`
					: `Added ${families.length} fonts`,
			);
		}
		if (failed.length > 0) {
			toast.error(
				failed.length === 1
					? `Couldn't add ${failed[0].fileName}`
					: `Couldn't add ${failed.length} files`,
				{ description: failed[0].reason },
			);
		}
	};

	const handleRemove = useCallback(async (family: string) => {
		try {
			await customFonts.remove({ family });
			toast.success(`Removed ${family}`, {
				description: "Text that uses it now shows in a standard font.",
			});
		} catch (error) {
			toast.error(`Couldn't remove ${family}`, {
				description: error instanceof Error ? error.message : undefined,
			});
		}
	}, []);

	const listHeight = Math.min(
		MAX_LIST_HEIGHT,
		filteredFonts.length * ROW_HEIGHT,
	);

	const handleSelect = useCallback(
		async ({ family }: { family: string }) => {
			if (!SYSTEM_FONTS.has(family) && !customFonts.has(family)) {
				try {
					await loadFullFont({ family });
				} catch {
					// ignore load failure, font will fall back to system default
				}
			}
			onValueChange?.(family);
			setOpen(false);
		},
		[onValueChange],
	);

	useEffect(() => {
		if (!open) {
			setSearch("");
			setActiveTab("all");
		}
	}, [open]);

	const activeTabLabel =
		FONT_TABS.find((t) => t.key === activeTab)?.label.toLowerCase() ?? "";

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				className={cn(
					"border-border bg-accent flex h-7 w-full cursor-pointer items-center justify-between gap-1 rounded-md border px-2.5 text-sm whitespace-nowrap focus-visible:border-primary focus-visible:ring-0 focus:outline-hidden",
					className,
				)}
			>
				<div className="flex min-w-0 items-center gap-1.5">
					<span className="text-muted-foreground [&_svg]:size-3.5 shrink-0">
						<HugeiconsIcon icon={TextIcon} />
					</span>
					<span className="truncate" style={{ fontFamily: defaultValue }}>
						{defaultValue ?? "Select a font"}
					</span>
				</div>
				<ChevronDown className="size-3 shrink-0 opacity-50" />
			</PopoverTrigger>
			<PopoverContent
				className="w-72 p-0 overflow-hidden"
				align="start"
				side="left"
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					searchInputRef.current?.focus();
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					event.stopPropagation();
				}}
			>
				<div className="relative px-3 py-1.5">
					<Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 shrink-0 opacity-50" />
					<Input
						ref={searchInputRef}
						placeholder={`Search ${activeTabLabel}...`}
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						size="xs"
						className="w-full pl-5 bg-transparent border-none! shadow-none!"
					/>
				</div>
				<div className="flex border-b px-3">
					{FONT_TABS.map((tab) => (
						<button
							key={tab.key}
							type="button"
							className={cn(
								"px-3 py-1.5 text-xs border-b-2 -mb-px",
								activeTab === tab.key
									? "border-foreground text-foreground"
									: "border-transparent text-muted-foreground hover:text-foreground",
							)}
							onClick={() => setActiveTab(tab.key)}
						>
							{tab.label}
						</button>
					))}
				</div>
				{activeTab === "my-fonts" && (
					<div className="border-b p-2">
						<Button
							variant="outline"
							size="sm"
							className="w-full gap-2"
							onClick={() => fileInputRef.current?.click()}
						>
							<Upload className="size-3.5" />
							Import fonts
						</Button>
						<input
							ref={fileInputRef}
							type="file"
							accept={FONT_FILE_EXTENSIONS.join(",")}
							multiple
							hidden
							data-font-files
							onChange={(event) => {
								const files = Array.from(event.target.files ?? []);
								event.target.value = "";
								if (files.length > 0) void handleImport(files);
							}}
						/>
					</div>
				)}
				{needsAtlas && status === "loading" && (
					<div className="py-8 text-center text-sm text-muted-foreground">
						Loading fonts...
					</div>
				)}
				{needsAtlas && status === "error" && (
					<div className="flex flex-col items-center gap-3 py-8 px-4">
						<p className="text-sm text-muted-foreground text-center">
							Failed to load font previews.
						</p>
						<Button variant="outline" size="sm" onClick={handleRetry}>
							Retry
						</Button>
					</div>
				)}
				{isReady && filteredFonts.length === 0 && (
					<div className="flex flex-col items-center gap-3 px-4 py-6 text-center text-sm text-muted-foreground">
						{typedName
							? "No fonts found."
							: activeTab === "my-fonts"
								? "Your TTF, OTF, WOFF and WOFF2 files go here."
								: "Star a font to keep it here."}
						{typedName && needsAtlas && (
							<Button
								variant="outline"
								size="sm"
								onClick={() => {
									onValueChange?.(typedName);
									setOpen(false);
								}}
							>
								Use “{typedName}” from this computer
							</Button>
						)}
					</div>
				)}
				{isReady && filteredFonts.length > 0 && (
					<List
						rowCount={filteredFonts.length}
						rowHeight={ROW_HEIGHT}
						overscanCount={OVERSCAN}
						rowComponent={FontRow}
						rowProps={{
							atlas,
							filteredFonts,
							selectedFont: defaultValue,
							onFontSelect: handleSelect,
							favorites,
							onFavoriteToggle: toggleFavorite,
							customFamilies,
							onFontRemove: activeTab === "my-fonts" ? handleRemove : null,
						}}
						style={{ height: listHeight, width: LIST_WIDTH }}
					/>
				)}
			</PopoverContent>
		</Popover>
	);
}

function FontSpritePreview({ entry }: { entry: FontAtlasEntry }) {
	return (
		<div
			className="shrink-0"
			style={{
				width: entry.w,
				height: ROW_HEIGHT,
				backgroundColor: "currentColor",
				WebkitMaskImage: `url(/fonts/font-chunk-${entry.ch}.avif)`,
				WebkitMaskPosition: `-${entry.x}px -${entry.y}px`,
				WebkitMaskRepeat: "no-repeat",
				maskImage: `url(/fonts/font-chunk-${entry.ch}.avif)`,
				maskPosition: `-${entry.x}px -${entry.y}px`,
				maskRepeat: "no-repeat",
				transform: `scale(${PREVIEW_SCALE})`,
				transformOrigin: "left center",
			}}
		/>
	);
}

type FontRowProps = {
	atlas: FontAtlas | null;
	filteredFonts: string[];
	selectedFont: string | undefined;
	onFontSelect: (params: { family: string }) => void;
	favorites: string[];
	onFavoriteToggle: (family: string) => void;
	customFamilies: string[];
	onFontRemove: ((family: string) => void) | null;
};

function FontRow({
	index,
	style,
	atlas,
	filteredFonts,
	selectedFont,
	onFontSelect,
	favorites,
	onFavoriteToggle,
	customFamilies,
	onFontRemove,
}: RowComponentProps<FontRowProps>) {
	const fontName = filteredFonts[index];
	const isSelected = fontName === selectedFont;
	const isFavorite = favorites.includes(fontName);
	// Fonts that are loaded show their own name. The rest have a picture of it.
	const isLoaded = SYSTEM_FONTS.has(fontName) || customFamilies.includes(fontName);
	const entry = isLoaded ? undefined : atlas?.fonts[fontName];

	return (
		<div
			style={style as CSSProperties}
			className={cn(
				"group flex w-full items-center gap-1 pr-2 hover:bg-popover-hover",
				isSelected && "bg-popover-hover",
			)}
		>
			<button
				type="button"
				className="flex h-full min-w-0 flex-1 cursor-pointer items-center overflow-hidden pl-3 outline-hidden"
				onClick={() => onFontSelect({ family: fontName })}
				aria-label={fontName}
			>
				{entry ? (
					<FontSpritePreview entry={entry} />
				) : (
					<span
						className="truncate text-xl text-foreground/85"
						style={{ fontFamily: `"${fontName}"` }}
					>
						{fontName}
					</span>
				)}
			</button>
			{onFontRemove && (
				<button
					type="button"
					className="cursor-pointer p-1 opacity-0 group-hover:opacity-60 hover:opacity-100 focus-visible:opacity-100"
					onClick={() => onFontRemove(fontName)}
					aria-label={`Remove ${fontName}`}
				>
					<Trash2 className="size-3.5" />
				</button>
			)}
			<button
				type="button"
				className={cn(
					"cursor-pointer p-1 hover:opacity-100 focus-visible:opacity-100",
					isFavorite ? "opacity-100" : "opacity-0 group-hover:opacity-60",
				)}
				onClick={() => onFavoriteToggle(fontName)}
				aria-label={
					isFavorite
						? `Remove ${fontName} from favorites`
						: `Add ${fontName} to favorites`
				}
				aria-pressed={isFavorite}
			>
				<Star className={cn("size-3.5", isFavorite && "fill-current")} />
			</button>
		</div>
	);
}
